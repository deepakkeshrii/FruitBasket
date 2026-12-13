import type { Request } from 'express';
import type { z } from 'zod';
import { env } from '../config/env.js';
import { execute, pool, queryOne, queryRows, withTransaction, type Queryable } from '../db/pool.js';
import { notify } from '../realtime/notify.js';
import type { AuthContext } from '../types/auth.js';
import { audit } from '../utils/audit.js';
import { conflict, forbidden, notFound } from '../utils/errors.js';
import { escapeLike, pageMeta, round2, toPage } from '../utils/helpers.js';
import type { adminReviewQuery, publicReviewQuery, reviewSchema } from '../validators/reviewValidators.js';

type ReviewInput = z.infer<typeof reviewSchema>;

interface ReviewRow {
  id: number;
  product_id: number;
  user_id: number;
  order_id: number;
  rating: number;
  title: string | null;
  body: string | null;
  status: 'pending' | 'approved' | 'rejected';
  moderation_note: string | null;
  reply_text: string | null;
  replied_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

/** "Priya Sharma" → "Priya S." Only this, never an email or full name, is shown publicly. */
export function publicName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  const first = parts[0] ?? 'Customer';
  return parts.length > 1 ? `${first} ${parts[parts.length - 1]![0]!.toUpperCase()}.` : first;
}

const initialStatus = () => (env.REVIEWS_AUTO_APPROVE ? 'approved' : 'pending');

async function productByKey(key: string, db: Queryable = pool) {
  const isId = /^\d+$/.test(key);
  const product = await queryOne<{ id: number; name: string; slug: string; is_active: number }>(
    db,
    `SELECT id, name, slug, is_active FROM products WHERE ${isId ? 'id' : 'slug'} = ?`,
    [key],
  );
  if (!product) throw notFound('Product not found.');
  return product;
}

/** Keeps the cached rating on products in step with the approved reviews. Run inside the writing transaction. */
async function recalculate(db: Queryable, productId: number) {
  await execute(
    db,
    `UPDATE products p SET
       rating_average = COALESCE((SELECT ROUND(AVG(r.rating), 2) FROM product_reviews r WHERE r.product_id = p.id AND r.status = 'approved'), 0),
       rating_count   = (SELECT COUNT(*) FROM product_reviews r WHERE r.product_id = p.id AND r.status = 'approved')
     WHERE p.id = ?`,
    [productId],
  );
}

/** The newest delivered order of this customer that contains the product: the proof of purchase. */
async function purchaseProof(db: Queryable, userId: number, productId: number) {
  return queryOne<{ order_id: number }>(
    db,
    `SELECT o.id AS order_id
       FROM orders o JOIN order_items oi ON oi.order_id = o.id
      WHERE o.user_id = ? AND oi.product_id = ? AND o.status = 'delivered'
      ORDER BY o.delivered_at DESC, o.id DESC LIMIT 1`,
    [userId, productId],
  );
}

const ownReviewDto = (r: ReviewRow) => ({
  id: r.id,
  rating: r.rating,
  title: r.title,
  body: r.body,
  status: r.status,
  moderationNote: r.status === 'rejected' ? r.moderation_note : null,
  reply: r.reply_text ? { text: r.reply_text, repliedAt: r.replied_at } : null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const reviewService = {
  publicName,

  async summary(productId: number) {
    const rows = await queryRows<{ rating: number; n: number }>(
      pool,
      `SELECT rating, COUNT(*) AS n FROM product_reviews WHERE product_id = ? AND status = 'approved' GROUP BY rating`,
      [productId],
    );
    const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let count = 0;
    let sum = 0;
    for (const r of rows) {
      distribution[r.rating] = Number(r.n);
      count += Number(r.n);
      sum += r.rating * Number(r.n);
    }
    return { average: count ? round2(sum / count) : 0, count, distribution };
  },

  /** Approved reviews of a product for everyone (no email, no full name). */
  async listPublic(key: string, q: z.infer<typeof publicReviewQuery>, viewer?: AuthContext) {
    const product = await productByKey(key);
    if (!product.is_active && !viewer?.isStaff) throw notFound('Product not found.');
    const page = toPage(q.page, q.limit, 50);
    const orderBy = { recent: 'r.created_at DESC', highest: 'r.rating DESC, r.created_at DESC', lowest: 'r.rating ASC, r.created_at DESC' }[q.sort];
    const where = `r.product_id = ? AND r.status = 'approved' ${q.rating ? 'AND r.rating = ?' : ''}`;
    const params: unknown[] = q.rating ? [product.id, q.rating] : [product.id];
    const [rows, total, summary] = await Promise.all([
      queryRows<ReviewRow & { full_name: string }>(
        pool,
        `SELECT r.*, u.full_name FROM product_reviews r JOIN users u ON u.id = r.user_id
          WHERE ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
        [...params, page.limit, page.offset],
      ),
      queryOne<{ n: number }>(pool, `SELECT COUNT(*) AS n FROM product_reviews r WHERE ${where}`, params),
      this.summary(product.id),
    ]);
    return {
      data: rows.map((r) => ({
        id: r.id,
        rating: r.rating,
        title: r.title,
        body: r.body,
        reviewerName: publicName(r.full_name),
        verifiedPurchase: true,
        createdAt: r.created_at,
        reply: r.reply_text ? { text: r.reply_text, repliedAt: r.replied_at } : null,
        isMine: viewer?.userId === r.user_id,
      })),
      meta: pageMeta(total?.n ?? 0, page),
      summary,
    };
  },

  /** What the signed-in customer may do on this product's review form. */
  async mine(key: string, auth: AuthContext) {
    const product = await productByKey(key);
    const existing = await queryOne<ReviewRow>(pool, 'SELECT * FROM product_reviews WHERE user_id = ? AND product_id = ?', [auth.userId, product.id]);
    if (existing) return { eligible: true, reason: null, review: ownReviewDto(existing) };
    const proof = await purchaseProof(pool, auth.userId, product.id);
    return {
      eligible: !!proof,
      reason: proof ? null : 'Only customers who have received this product can review it.',
      review: null,
    };
  },

  async create(auth: AuthContext, key: string, input: ReviewInput, req: Request) {
    const product = await productByKey(key);
    const status = initialStatus();
    const reviewId = await withTransaction(async (conn) => {
      const proof = await purchaseProof(conn, auth.userId, product.id);
      if (!proof) throw forbidden('Only customers who have received this product can review it.');
      const dup = await queryOne(conn, 'SELECT id FROM product_reviews WHERE user_id = ? AND product_id = ? FOR UPDATE', [auth.userId, product.id]);
      if (dup) throw conflict('You have already reviewed this product. You can edit your review instead.');
      const res = await execute(
        conn,
        `INSERT INTO product_reviews (product_id, user_id, order_id, rating, title, body, status) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [product.id, auth.userId, proof.order_id, input.rating, input.title, input.body, status],
      );
      if (status === 'approved') await recalculate(conn, product.id);
      await audit(req, 'review.created', 'review', res.insertId, { productId: product.id, rating: input.rating, status }, conn);
      return res.insertId;
    });
    void notify.reviewCreated(reviewId, product.name, status === 'pending');
    return this.mine(String(product.id), auth);
  },

  /** Editing sends the review back to moderation (unless auto-approve is on), so approved text can't be swapped silently. */
  async update(auth: AuthContext, reviewId: number, input: ReviewInput, req: Request) {
    const status = initialStatus();
    const productId = await withTransaction(async (conn) => {
      const r = await queryOne<ReviewRow>(conn, 'SELECT * FROM product_reviews WHERE id = ? FOR UPDATE', [reviewId]);
      if (!r || r.user_id !== auth.userId) throw notFound('Review not found.');
      await execute(
        conn,
        `UPDATE product_reviews SET rating = ?, title = ?, body = ?, status = ?, moderation_note = NULL, moderated_by = NULL, moderated_at = NULL
          WHERE id = ?`,
        [input.rating, input.title, input.body, status, reviewId],
      );
      await recalculate(conn, r.product_id);
      await audit(req, 'review.edited', 'review', reviewId, { rating: input.rating, status }, conn);
      return r.product_id;
    });
    const p = await queryOne<{ name: string }>(pool, 'SELECT name FROM products WHERE id = ?', [productId]);
    void notify.reviewCreated(reviewId, p?.name ?? '', status === 'pending');
    return this.mine(String(productId), auth);
  },

  async remove(auth: AuthContext, reviewId: number, req: Request) {
    await withTransaction(async (conn) => {
      const r = await queryOne<ReviewRow>(conn, 'SELECT * FROM product_reviews WHERE id = ? FOR UPDATE', [reviewId]);
      if (!r || r.user_id !== auth.userId) throw notFound('Review not found.');
      await execute(conn, 'DELETE FROM product_reviews WHERE id = ?', [reviewId]);
      await recalculate(conn, r.product_id);
      await audit(req, 'review.deleted', 'review', reviewId, { productId: r.product_id }, conn);
    });
  },

  /** All of the customer's own reviews, with their moderation state. */
  async listMine(auth: AuthContext) {
    const rows = await queryRows<ReviewRow & { product_name: string; product_slug: string }>(
      pool,
      `SELECT r.*, p.name AS product_name, p.slug AS product_slug FROM product_reviews r
         JOIN products p ON p.id = r.product_id WHERE r.user_id = ? ORDER BY r.created_at DESC`,
      [auth.userId],
    );
    return rows.map((r) => ({ ...ownReviewDto(r), product: { name: r.product_name, slug: r.product_slug } }));
  },

  /** Delivered products this customer has not reviewed yet (used to invite reviews from the order page). */
  async reviewableForOrder(auth: AuthContext, orderId: number) {
    const rows = await queryRows<{ product_id: number; slug: string | null; reviewed: number }>(
      pool,
      `SELECT oi.product_id, p.slug,
              EXISTS (SELECT 1 FROM product_reviews r WHERE r.user_id = o.user_id AND r.product_id = oi.product_id) AS reviewed
         FROM orders o JOIN order_items oi ON oi.order_id = o.id LEFT JOIN products p ON p.id = oi.product_id
        WHERE o.id = ? AND o.user_id = ? AND o.status = 'delivered'`,
      [orderId, auth.userId],
    );
    return rows.map((r) => ({ productId: r.product_id, slug: r.slug, reviewed: !!r.reviewed }));
  },

  // ------------------------------------------------------------------ staff
  async adminList(q: z.infer<typeof adminReviewQuery>) {
    const page = toPage(q.page, q.limit);
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    if (q.status) {
      where.push('r.status = ?');
      params.push(q.status);
    }
    if (q.productId) {
      where.push('r.product_id = ?');
      params.push(q.productId);
    }
    if (q.search) {
      const like = `%${escapeLike(q.search)}%`;
      where.push('(p.name LIKE ? OR u.full_name LIKE ? OR r.body LIKE ? OR r.title LIKE ?)');
      params.push(like, like, like, like);
    }
    const from = `FROM product_reviews r JOIN products p ON p.id = r.product_id JOIN users u ON u.id = r.user_id JOIN orders o ON o.id = r.order_id WHERE ${where.join(' AND ')}`;
    const [rows, total, counts] = await Promise.all([
      queryRows<ReviewRow & { product_name: string; product_slug: string; full_name: string; order_number: string }>(
        pool,
        `SELECT r.*, p.name AS product_name, p.slug AS product_slug, u.full_name, o.order_number ${from}
          ORDER BY FIELD(r.status, 'pending', 'approved', 'rejected'), r.created_at DESC LIMIT ? OFFSET ?`,
        [...params, page.limit, page.offset],
      ),
      queryOne<{ n: number }>(pool, `SELECT COUNT(*) AS n ${from}`, params),
      queryRows<{ status: string; n: number }>(pool, 'SELECT status, COUNT(*) AS n FROM product_reviews GROUP BY status'),
    ]);
    return {
      data: rows.map((r) => ({
        ...ownReviewDto(r),
        product: { id: r.product_id, name: r.product_name, slug: r.product_slug },
        reviewer: { id: r.user_id, name: r.full_name },
        orderNumber: r.order_number,
      })),
      meta: pageMeta(total?.n ?? 0, page),
      counts: Object.fromEntries(counts.map((c) => [c.status, Number(c.n)])) as Record<string, number>,
    };
  },

  async moderate(reviewId: number, status: 'approved' | 'rejected', note: string | null, req: Request) {
    const result = await withTransaction(async (conn) => {
      const r = await queryOne<ReviewRow & { product_name: string }>(
        conn,
        'SELECT r.*, p.name AS product_name FROM product_reviews r JOIN products p ON p.id = r.product_id WHERE r.id = ? FOR UPDATE',
        [reviewId],
      );
      if (!r) throw notFound('Review not found.');
      await execute(
        conn,
        'UPDATE product_reviews SET status = ?, moderation_note = ?, moderated_by = ?, moderated_at = NOW() WHERE id = ?',
        [status, note, req.auth!.userId, reviewId],
      );
      await recalculate(conn, r.product_id);
      await audit(req, `review.${status}`, 'review', reviewId, { productId: r.product_id, note }, conn);
      return r;
    });
    void notify.reviewModerated(reviewId, result.user_id, status, result.product_name);
    return { id: reviewId, status };
  },

  async reply(reviewId: number, text: string | null, req: Request) {
    const result = await withTransaction(async (conn) => {
      const r = await queryOne<ReviewRow & { product_name: string }>(
        conn,
        'SELECT r.*, p.name AS product_name FROM product_reviews r JOIN products p ON p.id = r.product_id WHERE r.id = ? FOR UPDATE',
        [reviewId],
      );
      if (!r) throw notFound('Review not found.');
      await execute(
        conn,
        text
          ? 'UPDATE product_reviews SET reply_text = ?, replied_by = ?, replied_at = NOW() WHERE id = ?'
          : 'UPDATE product_reviews SET reply_text = NULL, replied_by = NULL, replied_at = NULL WHERE id = ?',
        text ? [text, req.auth!.userId, reviewId] : [reviewId],
      );
      await audit(req, text ? 'review.replied' : 'review.reply_removed', 'review', reviewId, { productId: r.product_id }, conn);
      return r;
    });
    void notify.reviewModerated(reviewId, result.user_id, result.status, result.product_name);
    return { id: reviewId, reply: text };
  },

  /** Real customer quotes for the homepage: approved 4–5 star reviews that include a written comment. */
  async featured(limit = 6) {
    const rows = await queryRows<{ id: number; rating: number; body: string; full_name: string; product_name: string }>(
      pool,
      `SELECT r.id, r.rating, r.body, u.full_name, p.name AS product_name
         FROM product_reviews r JOIN users u ON u.id = r.user_id JOIN products p ON p.id = r.product_id
        WHERE r.status = 'approved' AND r.rating >= 4 AND CHAR_LENGTH(r.body) >= 20 AND p.is_active = 1
        ORDER BY r.created_at DESC LIMIT ?`,
      [limit],
    );
    return rows.map((r) => ({ id: r.id, customerName: publicName(r.full_name), location: null, rating: r.rating, message: r.body, productName: r.product_name }));
  },

  async pendingCount() {
    const row = await queryOne<{ n: number }>(pool, "SELECT COUNT(*) AS n FROM product_reviews WHERE status = 'pending'");
    return Number(row?.n ?? 0);
  },
};
