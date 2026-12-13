import { z } from 'zod';
import { PRODUCT_UNITS } from '../config/business.js';
import { booleanish, money, optionalText, pagination, quantity, trimmed } from './common.js';

export const productListQuery = pagination.extend({
  search: z.string().trim().max(100).optional(),
  category: z.string().trim().max(100).optional(),
  source: z.enum(['orchard', 'procured']).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  inStock: booleanish.optional(),
  featured: booleanish.optional(),
  seasonal: booleanish.optional(),
  onSale: booleanish.optional(),
  wholesale: booleanish.optional(),
  ids: z
    .string()
    .regex(/^\d+(,\d+)*$/)
    .transform((s) => s.split(',').map(Number).slice(0, 100))
    .optional(),
  sort: z.enum(['relevance', 'newest', 'price_asc', 'price_desc', 'name_asc', 'popular']).default('relevance'),
  limit: z.coerce.number().int().min(1).max(100).default(12),
});
export type ProductListQuery = z.infer<typeof productListQuery>;

export const adminProductListQuery = productListQuery.extend({
  status: z.enum(['all', 'active', 'inactive']).default('all'),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(['relevance', 'newest', 'price_asc', 'price_desc', 'name_asc', 'popular']).default('newest'),
});

export const productSchema = z
  .object({
    categoryId: z.coerce.number().int().positive('Choose a category.'),
    sku: trimmed(2, 40, 'SKU').regex(/^[A-Za-z0-9-_]+$/, 'SKU may contain letters, digits, - and _ only.').toUpperCase(),
    name: trimmed(2, 150, 'Product name'),
    slug: z.string().trim().max(170).regex(/^[a-z0-9-]*$/).optional(),
    shortDescription: optionalText(300),
    description: optionalText(5000),
    sourceType: z.enum(['orchard', 'procured']),
    origin: optionalText(120),
    grade: optionalText(40),
    qualityNotes: optionalText(500),
    unit: z.enum(PRODUCT_UNITS),
    unitLabel: optionalText(40),
    price: money,
    compareAtPrice: money.optional().nullable(),
    minOrderQty: quantity.default(1),
    qtyStep: quantity.default(1),
    maxOrderQty: quantity.optional().nullable(),
    isActive: z.boolean().default(true),
    isFeatured: z.boolean().default(false),
    isSeasonal: z.boolean().default(false),
    lowStockThreshold: z.coerce.number().min(0).max(1_000_000).optional(),
  })
  .refine((d) => d.compareAtPrice == null || d.compareAtPrice === 0 || d.compareAtPrice > d.price, {
    path: ['compareAtPrice'],
    message: 'Original price must be higher than the selling price.',
  })
  .refine((d) => d.maxOrderQty == null || d.maxOrderQty >= d.minOrderQty, {
    path: ['maxOrderQty'],
    message: 'Maximum order quantity must be at least the minimum.',
  });
export type ProductInput = z.infer<typeof productSchema>;

export const categorySchema = z.object({
  name: trimmed(2, 80, 'Category name'),
  description: optionalText(500),
  imageUrl: optionalText(500),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
  isActive: z.boolean().default(true),
});

export const wholesalePricingSchema = z.object({
  tiers: z
    .array(z.object({ minQuantity: quantity, pricePerUnit: money }))
    .max(10)
    .refine((tiers) => new Set(tiers.map((t) => t.minQuantity)).size === tiers.length, 'Tier quantities must be unique.'),
});

export const imageReorderSchema = z.object({
  primaryImageId: z.coerce.number().int().positive(),
});

export const newsletterSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')) });
