import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { randomToken } from '../utils/helpers.js';

export const CSRF_COOKIE = 'fb_csrf';
export const CSRF_HEADER = 'x-csrf-token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function issueToken(res: Response): string {
  const token = randomToken(24);
  res.cookie(CSRF_COOKIE, token, {
    httpOnly: false, // the frontend must read it and echo it in a header
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/',
  });
  return token;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/**
 * Double-submit cookie CSRF protection. Every state-changing request must send the value of the
 * `fb_csrf` cookie in the `X-CSRF-Token` header. A cross-site attacker can make the browser send the
 * cookie but cannot read it, so cannot forge the header. Combined with SameSite=Lax session cookies.
 */
export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  const cookieToken: unknown = req.cookies?.[CSRF_COOKIE];
  const hasCookie = typeof cookieToken === 'string' && cookieToken.length >= 16;
  if (!hasCookie) issueToken(res);

  if (SAFE_METHODS.has(req.method)) return next();

  const headerToken = req.get(CSRF_HEADER);
  if (!hasCookie || !headerToken || !safeEqual(headerToken, cookieToken as string)) {
    return next(new AppError(403, 'Invalid or missing CSRF token. Refresh the page and try again.', 'CSRF_INVALID'));
  }
  next();
}

/** GET /auth/csrf — returns (and if needed sets) the CSRF token. */
export function csrfTokenHandler(req: Request, res: Response) {
  const existing: unknown = req.cookies?.[CSRF_COOKIE];
  const token = typeof existing === 'string' && existing.length >= 16 ? existing : issueToken(res);
  res.json({ csrfToken: token });
}
