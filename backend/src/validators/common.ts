import { z } from 'zod';

export const idParam = z.object({ id: z.coerce.number().int().positive() });

export const trimmed = (min: number, max: number, label = 'This field') =>
  z
    .string({ error: `${label} is required.` })
    .trim()
    .min(min, min <= 1 ? `${label} is required.` : `${label} must be at least ${min} characters.`)
    .max(max, `${label} must be at most ${max} characters.`);

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be at most ${max} characters.`)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

export const email = z
  .string({ error: 'Email is required.' })
  .trim()
  .toLowerCase()
  .max(191)
  .pipe(z.email('Enter a valid email address.'));

/** Indian mobile number; stored normalised as 10 digits. */
export const phone = z
  .string({ error: 'Phone number is required.' })
  .trim()
  .transform((v) => v.replace(/[\s-]/g, '').replace(/^(\+91|0091|91(?=\d{10}$))/, ''))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number.'));

export const pincode = z
  .string({ error: 'PIN code is required.' })
  .trim()
  .regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit PIN code.');

export const password = z
  .string({ error: 'Password is required.' })
  .min(8, 'Password must be at least 8 characters.')
  .max(72, 'Password must be at most 72 characters.')
  .regex(/[A-Za-z]/, 'Password must contain a letter.')
  .regex(/\d/, 'Password must contain a number.');

export const money = z.coerce.number().min(0, 'Must be zero or more.').max(10_000_000).transform((n) => Math.round(n * 100) / 100);
export const quantity = z.coerce.number().positive('Quantity must be greater than zero.').max(1_000_000).transform((n) => Math.round(n * 1000) / 1000);

export const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the YYYY-MM-DD date format.');

export const booleanish = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => v === true || v === 'true' || v === '1');

export const gstNumber = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, 'Enter a valid 15-character GSTIN.');
