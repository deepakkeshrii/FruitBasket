import { z } from 'zod';
import { optionalText, pagination } from './common.js';

const rating = z.coerce
  .number({ error: 'Choose a star rating from 1 to 5.' })
  .int('Choose a star rating from 1 to 5.')
  .min(1, 'Choose a star rating from 1 to 5.')
  .max(5, 'Choose a star rating from 1 to 5.');

/** A written comment is optional, but when given it must say something useful. */
const body = z
  .string()
  .trim()
  .max(2000, 'Your review can be at most 2000 characters.')
  .optional()
  .nullable()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || v.length >= 10, 'Please write at least 10 characters, or leave the comment empty.');

export const reviewSchema = z.object({
  rating,
  title: optionalText(120),
  body,
});

export const publicReviewQuery = pagination.extend({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  sort: z.enum(['recent', 'highest', 'lowest']).default('recent'),
  rating: z.coerce.number().int().min(1).max(5).optional(),
});

export const adminReviewQuery = pagination.extend({
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  productId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().max(100).optional(),
});

export const moderateSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  note: optionalText(300),
});

export const replySchema = z.object({
  text: z
    .string()
    .trim()
    .max(1000, 'A reply can be at most 1000 characters.')
    .nullable()
    .transform((v) => (v ? v : null)),
});
