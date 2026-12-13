import { pool, queryOne, queryRows, type Queryable } from '../db/pool.js';
import { escapeLike } from '../utils/helpers.js';

export interface OrderRow {
  id: number;
  order_number: string;
  user_id: number;
  channel: 'retail' | 'wholesale';
  status: string;
  payment_method: string;
  payment_status: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  subtotal: number;
  delivery_fee: number;
  discount_total: number;
  grand_total: number;
  customer_notes: string | null;
  cancel_reason: string | null;
  idempotency_key: string;
  placed_at: Date;
  delivered_at: Date | null;
  cancelled_at: Date | null;
  updated_at: Date;
}

export interface OrderListFilters {
  userId?: number;
  status?: string;
  paymentStatus?: string;
  channel?: string;
  search?: string;
  from?: string;
  to?: string;
}

function buildWhere(f: OrderListFilters) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (f.userId) {
    where.push('o.user_id = ?');
    params.push(f.userId);
  }
  if (f.status) {
    where.push('o.status = ?');
    params.push(f.status);
  }
  if (f.paymentStatus) {
    where.push('o.payment_status = ?');
    params.push(f.paymentStatus);
  }
  if (f.channel) {
    where.push('o.channel = ?');
    params.push(f.channel);
  }
  if (f.search) {
    const like = `%${escapeLike(f.search)}%`;
    where.push('(o.order_number LIKE ? OR o.customer_name LIKE ? OR o.customer_phone LIKE ? OR o.customer_email LIKE ?)');
    params.push(like, like, like, like);
  }
  if (f.from) {
    where.push('o.placed_at >= ?');
    params.push(`${f.from} 00:00:00`);
  }
  if (f.to) {
    where.push('o.placed_at <= ?');
    params.push(`${f.to} 23:59:59`);
  }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export const orderRepository = {
  findById(id: number, db: Queryable = pool, lock = false) {
    return queryOne<OrderRow>(db, `SELECT * FROM orders WHERE id = ? ${lock ? 'FOR UPDATE' : ''}`, [id]);
  },

  findByIdempotencyKey(userId: number, key: string, db: Queryable = pool) {
    return queryOne<OrderRow>(db, 'SELECT * FROM orders WHERE user_id = ? AND idempotency_key = ?', [userId, key]);
  },

  async list(f: OrderListFilters, limit: number, offset: number) {
    const { sql, params } = buildWhere(f);
    const rows = await queryRows<OrderRow & { item_count: number; first_image: string | null; delivery_staff: string | null; city: string | null }>(
      pool,
      `SELECT o.*,
              (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS item_count,
              (SELECT pi.url FROM order_items oi JOIN product_images pi ON pi.product_id = oi.product_id
                WHERE oi.order_id = o.id ORDER BY pi.is_primary DESC, pi.sort_order LIMIT 1) AS first_image,
              (SELECT u.full_name FROM delivery_assignments da JOIN users u ON u.id = da.delivery_staff_id
                WHERE da.order_id = o.id AND da.status <> 'reassigned' ORDER BY da.id DESC LIMIT 1) AS delivery_staff,
              oa.city
         FROM orders o
         LEFT JOIN order_addresses oa ON oa.order_id = o.id
         ${sql}
        ORDER BY o.placed_at DESC, o.id DESC
        LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );
    const total = await queryOne<{ n: number }>(pool, `SELECT COUNT(*) AS n FROM orders o ${sql}`, params);
    return { rows, total: total?.n ?? 0 };
  },

  items(orderId: number, db: Queryable = pool) {
    return queryRows<{
      id: number; product_id: number; product_name: string; sku: string; source_type: string; unit: string;
      quantity: number; unit_price: number; line_total: number; image: string | null; slug: string | null;
    }>(
      db,
      `SELECT oi.*, p.slug,
              (SELECT pi.url FROM product_images pi WHERE pi.product_id = oi.product_id ORDER BY pi.is_primary DESC, pi.sort_order LIMIT 1) AS image
         FROM order_items oi LEFT JOIN products p ON p.id = oi.product_id
        WHERE oi.order_id = ? ORDER BY oi.id`,
      [orderId],
    );
  },

  address(orderId: number, db: Queryable = pool) {
    return queryOne<{
      full_name: string; phone: string; email: string; line1: string; line2: string | null; landmark: string | null;
      city: string; state: string; pincode: string; delivery_instructions: string | null; source_address_id: number | null;
    }>(db, 'SELECT * FROM order_addresses WHERE order_id = ?', [orderId]);
  },

  history(orderId: number, db: Queryable = pool) {
    return queryRows<{ id: number; from_status: string | null; to_status: string; note: string | null; changed_by_name: string | null; created_at: Date }>(
      db,
      `SELECT h.id, h.from_status, h.to_status, h.note, u.full_name AS changed_by_name, h.created_at
         FROM order_status_history h LEFT JOIN users u ON u.id = h.changed_by
        WHERE h.order_id = ? ORDER BY h.id`,
      [orderId],
    );
  },

  payment(orderId: number, db: Queryable = pool) {
    return queryOne<{
      id: number; method: string; provider: string | null; amount: number; amount_collected: number; amount_refunded: number;
      status: string; collected_by_name: string | null; collected_at: Date | null; refunded_at: Date | null; notes: string | null;
    }>(
      db,
      `SELECT p.*, u.full_name AS collected_by_name FROM payments p LEFT JOIN users u ON u.id = p.collected_by WHERE p.order_id = ?`,
      [orderId],
    );
  },

  activeAssignment(orderId: number, db: Queryable = pool) {
    return queryOne<{
      id: number; delivery_staff_id: number; staff_name: string; staff_phone: string | null; status: string;
      assigned_at: Date; started_at: Date | null; completed_at: Date | null; notes: string | null;
    }>(
      db,
      `SELECT da.*, u.full_name AS staff_name, u.phone AS staff_phone
         FROM delivery_assignments da JOIN users u ON u.id = da.delivery_staff_id
        WHERE da.order_id = ? AND da.status <> 'reassigned' ORDER BY da.id DESC LIMIT 1`,
      [orderId],
    );
  },

  returns(orderId: number, db: Queryable = pool) {
    return queryRows<{
      id: number; reason: string; status: string; refund_amount: number; restocked: number; resolution_note: string | null;
      created_at: Date; processed_at: Date | null;
    }>(db, 'SELECT * FROM returns WHERE order_id = ? ORDER BY id DESC', [orderId]);
  },
};
