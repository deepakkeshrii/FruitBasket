import 'dotenv/config';
import path from 'node:path';
import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .default('false')
  .transform((v) => v === 'true' || v === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().positive().default(3306),
  DB_USER: z.string().default('root'),
  DB_PASSWORD: z.string().default(''),
  DB_NAME: z.string().regex(/^[A-Za-z0-9_]+$/, 'DB_NAME may only contain letters, digits and underscores').default('fruitbasket'),
  DB_CONNECTION_LIMIT: z.coerce.number().int().positive().default(10),
  DB_SSL: booleanString,
  DB_TIMEZONE: z.string().regex(/^[+-]\d{2}:\d{2}$/).default('+05:30'),

  SESSION_TTL_HOURS: z.coerce.number().positive().default(168),
  COOKIE_SECURE: booleanString,
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),

  UPLOAD_DIR: z.string().default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(5),

  // true = new reviews go live immediately. false (default) = a staff member approves each review first.
  REVIEWS_AUTO_APPROVE: booleanString,

  SEED_DEFAULT_PASSWORD: z.string().min(8).default('FruitBasket@123'),
}).superRefine((value, ctx) => {
  if (value.NODE_ENV === 'production' && !value.DB_PASSWORD) {
    ctx.addIssue({
      code: 'custom',
      path: ['DB_PASSWORD'],
      message: 'DB_PASSWORD must be set in production',
    });
  }
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', z.treeifyError(parsed.error));
  process.exit(1);
}

const raw = parsed.data;

// Tests always run against an isolated database so they never touch development data.
const dbName = raw.NODE_ENV === 'test' ? `${raw.DB_NAME.replace(/_test$/, '')}_test` : raw.DB_NAME;

export const env = {
  ...raw,
  DB_NAME: dbName,
  isProduction: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  dbSsl: raw.NODE_ENV === 'production' || raw.DB_SSL,
  corsOrigins: raw.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  uploadDirAbsolute: path.resolve(process.cwd(), raw.UPLOAD_DIR),
  // Cookies must be Secure in production regardless of the flag.
  cookieSecure: raw.NODE_ENV === 'production' ? true : raw.COOKIE_SECURE,
};

export type Env = typeof env;
