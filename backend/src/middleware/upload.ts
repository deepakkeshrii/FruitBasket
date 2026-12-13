import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { env } from '../config/env.js';
import { badRequest } from '../utils/errors.js';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** Files are held in memory, verified by content (magic bytes), then written with a random name. */
export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 6 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      cb(badRequest('Only JPEG, PNG or WebP images are allowed.'));
      return;
    }
    cb(null, true);
  },
});

/** Detect the real image type from file signature; never trust the client's extension or MIME. */
export function detectImageType(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP')
    return 'webp';
  return null;
}

/** Validate and persist an uploaded image. Returns the public URL path (served under /uploads). */
export async function saveProductImage(file: Express.Multer.File): Promise<string> {
  const ext = detectImageType(file.buffer);
  if (!ext) throw badRequest(`"${file.originalname}" is not a valid JPEG, PNG or WebP image.`);
  const dir = path.join(env.uploadDirAbsolute, 'products');
  await fs.mkdir(dir, { recursive: true });
  const name = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${ext}`;
  await fs.writeFile(path.join(dir, name), file.buffer, { flag: 'wx' });
  return `/uploads/products/${name}`;
}

/** Remove a previously uploaded file. Ignores non-upload URLs (e.g. bundled seed images). */
export async function deleteUploadedFile(url: string): Promise<void> {
  if (!url.startsWith('/uploads/products/')) return;
  const name = path.basename(url);
  try {
    await fs.unlink(path.join(env.uploadDirAbsolute, 'products', name));
  } catch {
    // already gone
  }
}
