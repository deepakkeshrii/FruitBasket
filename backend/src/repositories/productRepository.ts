import { execute, pool, queryOne, queryRows, type Queryable } from '../db/pool.js';
import { escapeLike } from '../utils/helpers.js';
import type { ProductListQuery } from '../validators/catalogValidators.js';

export interface ProductRow {
  id: number;
  category_id: number;
  category_name: string;
  category_slug: string;
  sku: string;
  name: string;
  slug: string;
  short_description: string | null;
  description: string | null;
  source_type: 'orchard' | 'procured';
  origin: string | null;
  grade: string | null;
  quality_notes: string | null;
  unit: 'kg' | 'piece' | 'dozen' | 'box';
  unit_label: string | null;
  price: number;
  compare_at_price: number | null;
  min_order_qty: number;
  qty_step: number;
  max_order_qty: number | null;
  is_active: number;
  is_featured: number;
  is_seasonal: number;
  rating_average: number;
  rating_count: number;
  quantity_on_hand: number | null;
  low_stock_threshold: number | null;
  primary_image: string | null;
  has_wholesale: number;
  wholesale_min_qty: number | null;
  units_sold: number | null;
  created_at: Date;
  updated_at: Date;
}

export interface ImageRow {
  id: number;
  product_id: number;
  url: string;
  alt_text: string | null;
  sort_order: number;
  is_primary: number;
}

export interface TierRow {
  id: number;
  product_id: number;
  min_quantity: number;
  price_per_unit: number;
}

const SELECT_PRODUCT = `
  SELECT p.*, c.name AS category_name, c.slug AS category_slug,
         i.quantity_on_hand, i.low_stock_threshold,
         (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id
           ORDER BY pi.is_primary DESC, pi.sort_order, pi.id LIMIT 1) AS primary_image,
         EXISTS (SELECT 1 FROM wholesale_pricing wp WHERE wp.product_id = p.id AND wp.is_active = 1) AS has_wholesale,
         (SELECT MIN(wp.min_quantity) FROM wholesale_pricing wp WHERE wp.product_id = p.id AND wp.is_active = 1) AS wholesale_min_qty,
         (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi JOIN orders o ON o.id = oi.order_id
           WHERE oi.product_id = p.id AND o.status NOT IN ('cancelled','returned')
             AND o.placed_at >= DATE_SUB(NOW(), INTERVAL 90 DAY)) AS units_sold
    FROM products p
    JOIN categories c ON c.id = p.category_id
    LEFT JOIN inventory i ON i.product_id = p.id`;

const SORTS: Record<string, string> = {
  relevance: 'p.is_featured DESC, units_sold DESC, p.name ASC',
  newest: 'p.created_at DESC, p.id DESC',
  price_asc: 'p.price ASC, p.id ASC',
  price_desc: 'p.price DESC, p.id ASC',
  name_asc: 'p.name ASC',
  popular: 'units_sold DESC, p.name ASC',
};

export const productRepository = {
  async list(q: ProductListQuery & { status?: 'all' | 'active' | 'inactive' }, limit: number, offset: number) {
    const where: string[] = [];
    const params: unknown[] = [];

    const status = q.status ?? 'active';
    if (status === 'active') where.push('p.is_active = 1 AND c.is_active = 1');
    if (status === 'inactive') where.push('p.is_active = 0');

    if (q.search) {
      const like = `%${escapeLike(q.search)}%`;
      where.push('(p.name LIKE ? OR p.short_description LIKE ? OR p.origin LIKE ? OR c.name LIKE ? OR p.sku LIKE ?)');
      params.push(like, like, like, like, like);
    }
    if (q.category) {
      where.push('c.slug = ?');
      params.push(q.category);
    }
    if (q.source) {
      where.push('p.source_type = ?');
      params.push(q.source);
    }
    if (q.minPrice !== undefined) {
      where.push('p.price >= ?');
      params.push(q.minPrice);
    }
    if (q.maxPrice !== undefined) {
      where.push('p.price <= ?');
      params.push(q.maxPrice);
    }
    if (q.inStock) where.push('COALESCE(i.quantity_on_hand, 0) >= p.min_order_qty');
    if (q.featured) where.push('p.is_featured = 1');
    if (q.seasonal) where.push('p.is_seasonal = 1');
    if (q.onSale) where.push('p.compare_at_price IS NOT NULL AND p.compare_at_price > p.price');
    if (q.wholesale) {
      where.push(`p.source_type = 'orchard' AND EXISTS (SELECT 1 FROM wholesale_pricing wp2 WHERE wp2.product_id = p.id AND wp2.is_active = 1)`);
    }
    if (q.ids?.length) {
      where.push('p.id IN (?)');
      params.push(q.ids);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const orderBy = SORTS[q.sort] ?? SORTS.relevance;

    const [rows, countRow] = await Promise.all([
      queryRows<ProductRow>(pool, `${SELECT_PRODUCT} ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`, [...params, limit, offset]),
      queryOne<{ total: number }>(
        pool,
        `SELECT COUNT(*) AS total FROM products p JOIN categories c ON c.id = p.category_id
           LEFT JOIN inventory i ON i.product_id = p.id ${whereSql}`,
        params,
      ),
    ]);
    return { rows, total: countRow?.total ?? 0 };
  },

  findById(id: number, db: Queryable = pool) {
    return queryOne<ProductRow>(db, `${SELECT_PRODUCT} WHERE p.id = ?`, [id]);
  },

  findBySlug(slug: string) {
    return queryOne<ProductRow>(pool, `${SELECT_PRODUCT} WHERE p.slug = ?`, [slug]);
  },

  findManyByIds(ids: number[], db: Queryable = pool) {
    if (ids.length === 0) return Promise.resolve([] as ProductRow[]);
    return queryRows<ProductRow>(db, `${SELECT_PRODUCT} WHERE p.id IN (?)`, [ids]);
  },

  related(product: { id: number; category_id: number; source_type: string }, limit = 4) {
    return queryRows<ProductRow>(
      pool,
      `${SELECT_PRODUCT}
       WHERE p.is_active = 1 AND p.id <> ? AND (p.category_id = ? OR p.source_type = ?)
       ORDER BY (p.category_id = ?) DESC, units_sold DESC, p.name LIMIT ?`,
      [product.id, product.category_id, product.source_type, product.category_id, limit],
    );
  },

  images(productIds: number[], db: Queryable = pool) {
    if (productIds.length === 0) return Promise.resolve([] as ImageRow[]);
    return queryRows<ImageRow>(
      db,
      'SELECT * FROM product_images WHERE product_id IN (?) ORDER BY is_primary DESC, sort_order, id',
      [productIds],
    );
  },

  tiers(productIds: number[], db: Queryable = pool) {
    if (productIds.length === 0) return Promise.resolve([] as TierRow[]);
    return queryRows<TierRow>(
      db,
      'SELECT id, product_id, min_quantity, price_per_unit FROM wholesale_pricing WHERE product_id IN (?) AND is_active = 1 ORDER BY min_quantity',
      [productIds],
    );
  },

  async slugExists(slug: string, exceptId?: number) {
    const row = await queryOne(pool, 'SELECT id FROM products WHERE slug = ? AND id <> ?', [slug, exceptId ?? 0]);
    return !!row;
  },

  async insert(db: Queryable, d: Record<string, unknown>) {
    const result = await execute(
      db,
      `INSERT INTO products (category_id, sku, name, slug, short_description, description, source_type, origin, grade,
                             quality_notes, unit, unit_label, price, compare_at_price, min_order_qty, qty_step, max_order_qty,
                             is_active, is_featured, is_seasonal)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        d.categoryId, d.sku, d.name, d.slug, d.shortDescription, d.description, d.sourceType, d.origin, d.grade,
        d.qualityNotes, d.unit, d.unitLabel, d.price, d.compareAtPrice || null, d.minOrderQty, d.qtyStep, d.maxOrderQty ?? null,
        d.isActive ? 1 : 0, d.isFeatured ? 1 : 0, d.isSeasonal ? 1 : 0,
      ],
    );
    return result.insertId;
  },

  update(db: Queryable, id: number, d: Record<string, unknown>) {
    return execute(
      db,
      `UPDATE products SET category_id = ?, sku = ?, name = ?, slug = ?, short_description = ?, description = ?, source_type = ?,
              origin = ?, grade = ?, quality_notes = ?, unit = ?, unit_label = ?, price = ?, compare_at_price = ?, min_order_qty = ?,
              qty_step = ?, max_order_qty = ?, is_active = ?, is_featured = ?, is_seasonal = ?
        WHERE id = ?`,
      [
        d.categoryId, d.sku, d.name, d.slug, d.shortDescription, d.description, d.sourceType, d.origin, d.grade, d.qualityNotes,
        d.unit, d.unitLabel, d.price, d.compareAtPrice || null, d.minOrderQty, d.qtyStep, d.maxOrderQty ?? null,
        d.isActive ? 1 : 0, d.isFeatured ? 1 : 0, d.isSeasonal ? 1 : 0, id,
      ],
    );
  },
};
