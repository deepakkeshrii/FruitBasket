import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import type { Permission } from '../config/rbac.js';
import { sessionRepository } from '../repositories/sessionRepository.js';
import { forbidden, unauthorized } from '../utils/errors.js';
import { sha256 } from '../utils/helpers.js';

export const SESSION_COOKIE = 'fb_session';

export function sessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: env.SESSION_TTL_HOURS * 3600 * 1000,
  };
}

/**
 * Resolve the session cookie into `req.auth`. Never throws for anonymous requests;
 * use `requireAuth` / `requirePermission` to enforce access.
 */
export async function loadSession(req: Request, res: Response, next: NextFunction) {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return next();

  const idHash = sha256(token);
  const row = await sessionRepository.findWithUser(idHash);
  if (!row || row.expires_at.getTime() < Date.now() || row.status !== 'active') {
    if (row) await sessionRepository.delete(idHash);
    res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions(), maxAge: undefined });
    return next();
  }

  const { roles, permissions, isStaff } = await sessionRepository.rolesAndPermissions(row.user_id);
  req.auth = {
    userId: row.user_id,
    sessionId: idHash,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    roles,
    permissions,
    isStaff,
    wholesaleStatus: row.wholesale_status,
  };

  // Record activity at most once every 5 minutes to avoid a write per request.
  if (Date.now() - row.last_seen_at.getTime() > 5 * 60 * 1000) {
    sessionRepository.touch(idHash).catch(() => undefined);
  }
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth) return next(unauthorized());
  next();
}

/** Require an authenticated user holding at least one of the given permissions. */
export function requirePermission(...permissions: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(unauthorized());
    if (!permissions.some((p) => req.auth!.permissions.has(p))) return next(forbidden());
    next();
  };
}

/** Require an authenticated user holding at least one of the given roles. */
export function requireRole(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(unauthorized());
    if (!roles.some((r) => req.auth!.roles.includes(r))) return next(forbidden());
    next();
  };
}

export const hasPermission = (req: Request, permission: Permission): boolean =>
  !!req.auth?.permissions.has(permission);
