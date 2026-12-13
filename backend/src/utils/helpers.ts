import crypto from 'node:crypto';

/** Round to 2 decimal places (money). */
export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
/** Round to 3 decimal places (quantities). */
export const round3 = (n: number): number => Math.round((n + Number.EPSILON) * 1000) / 1000;

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160);
}

export const randomToken = (bytes = 32): string => crypto.randomBytes(bytes).toString('base64url');
export const sha256 = (value: string): string => crypto.createHash('sha256').update(value).digest('hex');

/** Human-friendly, unique-enough reference codes, e.g. FB-20261204-7K3QX. */
export function generateCode(prefix: string, date = new Date()): string {
  const ymd = date.toISOString().slice(0, 10).replace(/-/g, '');
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = crypto.randomBytes(5);
  for (const b of bytes) suffix += alphabet[b % alphabet.length];
  return `${prefix}-${ymd}-${suffix}`;
}

/** True if `qty` is a whole multiple of `step` (within float tolerance). */
export function isMultipleOf(qty: number, step: number): boolean {
  if (step <= 0) return true;
  const ratio = qty / step;
  return Math.abs(ratio - Math.round(ratio)) < 1e-6;
}

export interface PageParams {
  page: number;
  limit: number;
  offset: number;
}

export function toPage(page?: number, limit?: number, maxLimit = 100): PageParams {
  const p = Math.max(1, Math.floor(page ?? 1));
  const l = Math.min(maxLimit, Math.max(1, Math.floor(limit ?? 20)));
  return { page: p, limit: l, offset: (p - 1) * l };
}

export function pageMeta(total: number, { page, limit }: PageParams) {
  return { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

/** Escape LIKE wildcards in user input. */
export const escapeLike = (s: string): string => s.replace(/[\\%_]/g, (c) => `\\${c}`);
