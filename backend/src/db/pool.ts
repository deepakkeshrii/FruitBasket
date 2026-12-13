import mysql, {
  type Pool,
  type PoolConnection,
  type ResultSetHeader,
  type RowDataPacket,
} from 'mysql2/promise';
import { env } from '../config/env.js';

/** Anything that can run a query: the shared pool or a transaction connection. */
export type Queryable = Pool | PoolConnection;

export const pool: Pool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  ssl: env.dbSsl ? { minVersion: 'TLSv1.2' } : undefined,
  connectionLimit: env.DB_CONNECTION_LIMIT,
  waitForConnections: true,
  charset: 'utf8mb4_unicode_ci',
  timezone: env.DB_TIMEZONE,
  decimalNumbers: true,
  // DATE columns are calendar dates: keep them as 'YYYY-MM-DD' strings so no time-zone shift can move them a day.
  dateStrings: ['DATE'],
  supportBigNumbers: true,
  bigNumberStrings: false,
});

// Keep the session time zone aligned with the store so NOW()/DATE() match the business day.
pool.on('connection', (connection) => {
  connection.query(`SET time_zone = '${env.DB_TIMEZONE}'`);
});

/** Run a parameterized SELECT and return typed rows. */
export async function queryRows<T>(db: Queryable, sql: string, params: unknown[] = []): Promise<T[]> {
  const [rows] = await db.query<RowDataPacket[]>(sql, params);
  return rows as unknown as T[];
}

/** Run a parameterized SELECT and return the first row or null. */
export async function queryOne<T>(db: Queryable, sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await queryRows<T>(db, sql, params);
  return rows[0] ?? null;
}

/** Run a parameterized INSERT/UPDATE/DELETE. */
export async function execute(db: Queryable, sql: string, params: unknown[] = []): Promise<ResultSetHeader> {
  const [result] = await db.query<ResultSetHeader>(sql, params);
  return result;
}

/**
 * Run `work` inside a database transaction. Commits on success, rolls back on any error.
 * Use SELECT ... FOR UPDATE inside `work` to lock rows that are being changed (e.g. stock).
 */
export async function withTransaction<T>(work: (conn: PoolConnection) => Promise<T>, maxAttempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await runTransaction(work);
    } catch (error) {
      const code = (error as { code?: string }).code;
      // InnoDB resolves deadlocks by rolling one transaction back; retrying it is the documented remedy.
      if ((code === 'ER_LOCK_DEADLOCK' || code === 'ER_LOCK_WAIT_TIMEOUT') && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 25 * attempt + Math.random() * 25));
        continue;
      }
      throw error;
    }
  }
}

async function runTransaction<T>(work: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (error) {
    try {
      await conn.rollback();
    } catch {
      // ignore rollback failures; the original error is more useful
    }
    throw error;
  } finally {
    conn.release();
  }
}

export async function closePool(): Promise<void> {
  await pool.end();
}
