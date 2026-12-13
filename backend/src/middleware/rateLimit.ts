import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const message = (msg: string) => ({ error: { code: 'RATE_LIMITED', message: msg } });

/** Broad limit for the whole API. */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.isTest ? 100_000 : 1000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: message('Too many requests. Please slow down and try again shortly.'),
});

/** Strict limit for credential endpoints to slow brute-force attempts. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.isTest ? 100_000 : 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: message('Too many attempts. Please wait 15 minutes and try again.'),
});

/** Limit for order placement and other write-heavy customer actions. */
export const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: env.isTest ? 100_000 : 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: message('Too many requests. Please wait a minute and try again.'),
});
