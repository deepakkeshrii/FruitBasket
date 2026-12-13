import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { loadSession } from './middleware/auth.js';
import { csrfProtection } from './middleware/csrf.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { apiRouter } from './routes/index.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // Behind the Next.js dev proxy / a reverse proxy: trust the first hop for req.ip and rate limiting.
  app.set('trust proxy', 1);

  app.use(
    helmet({
      // Product images are loaded by the storefront on another origin in some setups.
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || env.corsOrigins.includes(origin)),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key'],
    }),
  );
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());

  // Uploaded product images (validated by content on upload; served as static files only).
  app.use(
    '/uploads',
    express.static(env.uploadDirAbsolute, {
      index: false,
      dotfiles: 'deny',
      maxAge: env.isProduction ? '7d' : 0,
      setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
    }),
  );

  app.use('/api/v1', apiLimiter, csrfProtection, loadSession, apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
