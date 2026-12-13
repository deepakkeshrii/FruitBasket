import { reviewService } from './reviewService.js';
import type { Request } from 'express';
import type { z } from 'zod';
import { execute, pool, queryOne, queryRows, withTransaction } from '../db/pool.js';
import { deleteUploadedFile, saveProductImage } from '../middleware/upload.js';
import { productRepository, type ImageRow, type ProductRow, type TierRow } from '../repositories/productRepository.js';
import { isApprovedWholesale, type AuthContext } from '../types/auth.js';
import { audit } from '../utils/audit.js';
import { badRequest, conflict, notFound, unprocessable } from '../utils/errors.js';
import { pageMeta, slugify, toPage } from '../utils/helpers.js';
import type {
  adminProductListQuery,
  categorySchema,
  ProductInput,
  ProductListQuery,
  wholesalePricingSchema,
} from '../validators/catalogValidators.js';

/** Who is looking: wholesale tier prices are only shown to approved wholesale buyers and staff. */
const canSeeWholesale = (auth?: AuthContext) => !!auth && (auth.isStaff || isApprovedWholesale(auth));

export function toProductDto(row: ProductRow, images: ImageRow[] = [], tiers: TierRow[] = [], viewer?: AuthContext) {
  const available = Number(row.quantity_on_hand ?? 0);
  const threshold = Number(row.low_stock_threshold ?? 0);
  const discountPercent =
    row.compare_at_price && row.compare_at_price > row.price
      ? Math.round(((row.compare_at_price - row.price) / row.compare_at_price) * 100)
      : 0;
  const wholesaleEligible = row.source_type === 'orchard' && !!row.has_wholesale;
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    slug: row.slug,
    shortDescription: row.short_description,
    description: row.description,
    sourceType: row.source_type,
    origin: row.origin,
    grade: row.grade,
    qualityNotes: row.quality_notes,
    unit: row.unit,
    unitLabel: row.unit_label,
    price: row.price,
    compareAtPrice: row.compare_at_price,
    discountPercent,
    minOrderQty: row.min_order_qty,
    qtyStep: row.qty_step,
    maxOrderQty: row.max_order_qty,
    isActive: !!row.is_active,
    isFeatured: !!row.is_featured,
    isSeasonal: !!row.is_seasonal,
    category: { id: row.category_id, name: row.category_name, slug: row.category_slug },
    stock: {
      available,
      inStock: available >= row.min_order_qty,
      lowStock: available > 0 && available <= threshold,
      ...(viewer?.isStaff ? { lowStockThreshold: threshold } : {}),
    },
    primaryImage: row.primary_image,
    images: images.map((i) => ({ id: i.id, url: i.url, altText: i.alt_text ?? row.name, isPrimary: !!i.is_primary })),
    unitsSold: Number(row.units_sold ?? 0),
    rating: { average: Number(row.rating_average ?? 0), count: Number(row.rating_count ?? 0) },
    wholesale: {
      eligible: wholesaleEligible,
      minQuantity: wholesaleEligible ? row.wholesale_min_qty : null,
      tiers: wholesaleEligible && canSeeWholesale(viewer)
        ? tiers.map((t) => ({ minQuantity: t.min_quantity, pricePerUnit: t.price_per_unit }))
        : [],
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export type ProductDto = ReturnType<typeof toProductDto>;

async function hydrate(rows: ProductRow[], viewer?: AuthContext, withImages = false) {
  const ids = rows.map((r) => r.id);
  const [images, tiers] = await Promise.all([
    withImages ? productRepository.images(ids) : Promise.resolve([] as ImageRow[]),
    productRepository.tiers(ids),
  ]);
  return rows.map((r) =>
    toProductDto(
      r,
      images.filter((i) => i.product_id === r.id),
      tiers.filter((t) => t.product_id === r.id),
      viewer,
    ),
  );
}

async function uniqueSlug(base: string, exceptId?: number) {
  let slug = slugify(base) || 'product';
  let n = 2;
  while (await productRepository.slugExists(slug, exceptId)) slug = `${slugify(base)}-${n++}`;
  return slug;
}

async function assertCategory(categoryId: number) {
  const cat = await queryOne(pool, 'SELECT id FROM categories WHERE id = ?', [categoryId]);
  if (!cat) throw badRequest('Category does not exist.', [{ path: 'categoryId', message: 'Choose a valid category.' }]);
}

export const productService = {
  async list(q: ProductListQuery, viewer?: AuthContext) {
    const page = toPage(q.page, q.limit);
    const { rows, total } = await productRepository.list(q, page.limit, page.offset);
    return { data: await hydrate(rows, viewer), meta: pageMeta(total, page) };
  },

  async adminList(q: z.infer<typeof adminProductListQuery>, viewer: AuthContext) {
    const page = toPage(q.page, q.limit);
    const { rows, total } = await productRepository.list(q, page.limit, page.offset);
    return { data: await hydrate(rows, viewer), meta: pageMeta(total, page) };
  },

  /** Look up by numeric id or slug. Inactive products are visible to staff only. */
  async get(idOrSlug: string, viewer?: AuthContext) {
    const row = /^\d+$/.test(idOrSlug)
      ? await productRepository.findById(Number(idOrSlug))
      : await productRepository.findBySlug(idOrSlug);
    if (!row || (!row.is_active && !viewer?.isStaff)) throw notFound('Product not found.');
    const [dto] = await hydrate([row], viewer, true);
    return dto;
  },

  async related(idOrSlug: string, viewer?: AuthContext) {
    const product = await this.get(idOrSlug, viewer);
    const rows = await productRepository.related({ id: product.id, category_id: product.category.id, source_type: product.sourceType });
    return hydrate(rows, viewer);
  },

  async home(viewer?: AuthContext) {
    const base = { page: 1, sort: 'relevance' as const, search: undefined };
    const [featured, apples, seasonal, bestSellers, offers, categories, testimonials] = await Promise.all([
      productRepository.list({ ...base, featured: true, limit: 8 } as ProductListQuery, 8, 0),
      productRepository.list({ ...base, source: 'orchard', limit: 8 } as ProductListQuery, 8, 0),
      productRepository.list({ ...base, seasonal: true, limit: 8 } as ProductListQuery, 8, 0),
      productRepository.list({ ...base, sort: 'popular', limit: 8 } as ProductListQuery, 8, 0),
      productRepository.list({ ...base, onSale: true, sort: 'price_asc', limit: 4 } as ProductListQuery, 4, 0),
      this.categories(false),
      reviewService.featured(6), // real, approved customer reviews (the old testimonials table is no longer shown)
    ]);
    const statsRow = await queryOne<{ products: number; customers: number; orchard_kg: number }>(
      pool,
      `SELECT (SELECT COUNT(*) FROM products WHERE is_active = 1) AS products,
              (SELECT COUNT(DISTINCT user_id) FROM orders WHERE status = 'delivered') AS customers,
              (SELECT COALESCE(SUM(quantity), 0) FROM orchard_harvests WHERE harvest_date >= DATE_SUB(CURDATE(), INTERVAL 365 DAY)) AS orchard_kg`,
    );
    const harvests = await queryRows<{
      harvest_code: string; product_name: string; slug: string; orchard_block: string; harvest_date: string; quantity: number;
      grade: string; brix_level: number | null;
    }>(
      pool,
      `SELECT h.harvest_code, p.name AS product_name, p.slug, h.orchard_block, h.harvest_date, h.quantity, h.grade, h.brix_level
         FROM orchard_harvests h JOIN products p ON p.id = h.product_id
        WHERE p.is_active = 1 ORDER BY h.harvest_date DESC, h.id DESC LIMIT 3`,
    );
    return {
      latestHarvests: harvests.map((h) => ({
        code: h.harvest_code, productName: h.product_name, productSlug: h.slug, orchardBlock: h.orchard_block,
        harvestDate: h.harvest_date, quantity: Number(h.quantity), grade: h.grade, brixLevel: h.brix_level,
      })),
      featured: await hydrate(featured.rows, viewer),
      apples: await hydrate(apples.rows, viewer),
      seasonal: await hydrate(seasonal.rows, viewer),
      bestSellers: await hydrate(bestSellers.rows, viewer),
      offers: await hydrate(offers.rows, viewer),
      categories,
      testimonials,
      stats: {
        activeProducts: statsRow?.products ?? 0,
        happyCustomers: statsRow?.customers ?? 0,
        orchardHarvestKgThisYear: Number(statsRow?.orchard_kg ?? 0),
      },
    };
  },

  async create(input: ProductInput, req: Request) {
    await assertCategory(input.categoryId);
    const slug = input.slug ? await uniqueSlug(input.slug) : await uniqueSlug(input.name);
    const id = await withTransaction(async (conn) => {
      const productId = await productRepository.insert(conn, { ...input, slug });
      await execute(conn, 'INSERT INTO inventory (product_id, low_stock_threshold) VALUES (?, ?)', [
        productId,
        input.lowStockThreshold ?? 10,
      ]);
      await audit(req, 'product.created', 'product', productId, { sku: input.sku, name: input.name, price: input.price }, conn);
      return productId;
    });
    return this.get(String(id), req.auth);
  },

  async update(id: number, input: ProductInput, req: Request) {
    const existing = await productRepository.findById(id);
    if (!existing) throw notFound('Product not found.');
    await assertCategory(input.categoryId);
    if (existing.source_type === 'orchard' && input.sourceType === 'procured' && existing.has_wholesale) {
      throw unprocessable('Remove the wholesale pricing before changing this product to an externally procured product.');
    }
    const slug = input.slug ? await uniqueSlug(input.slug, id) : existing.slug;
    await withTransaction(async (conn) => {
      await productRepository.update(conn, id, { ...input, slug });
      if (input.lowStockThreshold !== undefined) {
        await execute(conn, 'UPDATE inventory SET low_stock_threshold = ? WHERE product_id = ?', [input.lowStockThreshold, id]);
      }
      await audit(
        req,
        'product.updated',
        'product',
        id,
        {
          before: { price: existing.price, isActive: !!existing.is_active, sourceType: existing.source_type },
          after: { price: input.price, isActive: input.isActive, sourceType: input.sourceType },
        },
        conn,
      );
    });
    return this.get(String(id), req.auth);
  },

  /** Products with order history cannot be hard-deleted; they are deactivated instead. */
  async deactivate(id: number, req: Request) {
    const existing = await productRepository.findById(id);
    if (!existing) throw notFound('Product not found.');
    await withTransaction(async (conn) => {
      await execute(conn, 'UPDATE products SET is_active = 0 WHERE id = ?', [id]);
      await execute(conn, 'DELETE FROM cart_items WHERE product_id = ?', [id]);
      await audit(req, 'product.deactivated', 'product', id, { sku: existing.sku }, conn);
    });
  },

  async addImages(productId: number, files: Express.Multer.File[], req: Request) {
    if (!files?.length) throw badRequest('Choose at least one image to upload.');
    const product = await productRepository.findById(productId);
    if (!product) throw notFound('Product not found.');
    const existing = await productRepository.images([productId]);
    if (existing.length + files.length > 8) throw badRequest('A product can have at most 8 images.');

    const urls: string[] = [];
    try {
      for (const f of files) urls.push(await saveProductImage(f));
    } catch (error) {
      await Promise.all(urls.map(deleteUploadedFile));
      throw error;
    }
    await withTransaction(async (conn) => {
      let order = existing.length;
      for (const url of urls) {
        await execute(
          conn,
          'INSERT INTO product_images (product_id, url, alt_text, sort_order, is_primary) VALUES (?, ?, ?, ?, ?)',
          [productId, url, product.name, order, existing.length === 0 && order === 0 ? 1 : 0],
        );
        order++;
      }
      await audit(req, 'product.images_added', 'product', productId, { count: urls.length }, conn);
    });
    return this.get(String(productId), req.auth);
  },

  async deleteImage(productId: number, imageId: number, req: Request) {
    const image = await queryOne<ImageRow>(pool, 'SELECT * FROM product_images WHERE id = ? AND product_id = ?', [imageId, productId]);
    if (!image) throw notFound('Image not found.');
    await withTransaction(async (conn) => {
      await execute(conn, 'DELETE FROM product_images WHERE id = ?', [imageId]);
      if (image.is_primary) {
        await execute(
          conn,
          'UPDATE product_images SET is_primary = 1 WHERE product_id = ? ORDER BY sort_order, id LIMIT 1',
          [productId],
        );
      }
      await audit(req, 'product.image_deleted', 'product', productId, { imageId }, conn);
    });
    await deleteUploadedFile(image.url);
    return this.get(String(productId), req.auth);
  },

  async setPrimaryImage(productId: number, imageId: number, req: Request) {
    const image = await queryOne(pool, 'SELECT id FROM product_images WHERE id = ? AND product_id = ?', [imageId, productId]);
    if (!image) throw notFound('Image not found.');
    await withTransaction(async (conn) => {
      await execute(conn, 'UPDATE product_images SET is_primary = (id = ?) WHERE product_id = ?', [imageId, productId]);
    });
    return this.get(String(productId), req.auth);
  },

  // ---- Wholesale pricing ----
  async getWholesalePricing(productId: number) {
    const product = await productRepository.findById(productId);
    if (!product) throw notFound('Product not found.');
    const tiers = await productRepository.tiers([productId]);
    return {
      productId,
      productName: product.name,
      unit: product.unit,
      retailPrice: product.price,
      sourceType: product.source_type,
      tiers: tiers.map((t) => ({ minQuantity: t.min_quantity, pricePerUnit: t.price_per_unit })),
    };
  },

  /** Business rule: only own-orchard products can be sold wholesale. */
  async setWholesalePricing(productId: number, input: z.infer<typeof wholesalePricingSchema>, req: Request) {
    const product = await productRepository.findById(productId);
    if (!product) throw notFound('Product not found.');
    if (input.tiers.length > 0 && product.source_type !== 'orchard') {
      throw unprocessable('Only own-orchard products can have wholesale pricing. Externally procured fruits are retail-only.');
    }
    if (input.tiers.some((t) => t.pricePerUnit > product.price)) {
      throw unprocessable('Wholesale prices cannot be higher than the retail price.');
    }
    await withTransaction(async (conn) => {
      await execute(conn, 'DELETE FROM wholesale_pricing WHERE product_id = ?', [productId]);
      for (const t of input.tiers) {
        await execute(conn, 'INSERT INTO wholesale_pricing (product_id, min_quantity, price_per_unit) VALUES (?, ?, ?)', [
          productId,
          t.minQuantity,
          t.pricePerUnit,
        ]);
      }
      await audit(req, 'wholesale.pricing_updated', 'product', productId, { tiers: input.tiers }, conn);
    });
    return this.getWholesalePricing(productId);
  },

  // ---- Categories ----
  async categories(includeInactive: boolean) {
    const rows = await queryRows<{
      id: number; name: string; slug: string; description: string | null; image_url: string | null;
      sort_order: number; is_active: number; product_count: number;
    }>(
      pool,
      `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_active = 1) AS product_count
         FROM categories c ${includeInactive ? '' : 'WHERE c.is_active = 1'}
        ORDER BY c.sort_order, c.name`,
    );
    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description,
      imageUrl: c.image_url,
      sortOrder: c.sort_order,
      isActive: !!c.is_active,
      productCount: c.product_count,
    }));
  },

  async createCategory(input: z.infer<typeof categorySchema>, req: Request) {
    const slug = slugify(input.name);
    const exists = await queryOne(pool, 'SELECT id FROM categories WHERE slug = ? OR name = ?', [slug, input.name]);
    if (exists) throw conflict('A category with this name already exists.');
    const result = await execute(
      pool,
      'INSERT INTO categories (name, slug, description, image_url, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?)',
      [input.name, slug, input.description, input.imageUrl, input.sortOrder, input.isActive ? 1 : 0],
    );
    await audit(req, 'category.created', 'category', result.insertId, { name: input.name });
    return { id: result.insertId, slug, ...input };
  },

  async updateCategory(id: number, input: z.infer<typeof categorySchema>, req: Request) {
    const existing = await queryOne(pool, 'SELECT id FROM categories WHERE id = ?', [id]);
    if (!existing) throw notFound('Category not found.');
    const slug = slugify(input.name);
    const clash = await queryOne(pool, 'SELECT id FROM categories WHERE (slug = ? OR name = ?) AND id <> ?', [slug, input.name, id]);
    if (clash) throw conflict('A category with this name already exists.');
    await execute(
      pool,
      'UPDATE categories SET name = ?, slug = ?, description = ?, image_url = ?, sort_order = ?, is_active = ? WHERE id = ?',
      [input.name, slug, input.description, input.imageUrl, input.sortOrder, input.isActive ? 1 : 0, id],
    );
    await audit(req, 'category.updated', 'category', id, { name: input.name, isActive: input.isActive });
    return { id, slug, ...input };
  },

  async deleteCategory(id: number, req: Request) {
    const inUse = await queryOne<{ n: number }>(pool, 'SELECT COUNT(*) AS n FROM products WHERE category_id = ?', [id]);
    if (inUse && inUse.n > 0) throw conflict('This category still has products. Move them or deactivate the category instead.');
    const result = await execute(pool, 'DELETE FROM categories WHERE id = ?', [id]);
    if (result.affectedRows === 0) throw notFound('Category not found.');
    await audit(req, 'category.deleted', 'category', id);
  },

  async subscribeNewsletter(email: string) {
    await execute(
      pool,
      'INSERT INTO newsletter_subscribers (email) VALUES (?) ON DUPLICATE KEY UPDATE is_active = 1',
      [email],
    );
  },
};
