import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { env } from '../config/env.js';

const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

function serverConnection(database?: string) {
  return mysql.createConnection({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database,
    ssl: env.dbSsl ? { minVersion: 'TLSv1.2' } : undefined,
    charset: 'utf8mb4_unicode_ci',
    multipleStatements: false,
  });
}

/** CREATE DATABASE IF NOT EXISTS with utf8mb4. The name is validated by the env schema. */
export async function createDatabase(name = env.DB_NAME): Promise<void> {
  const conn = await serverConnection();
  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } finally {
    await conn.end();
  }
}

export async function dropDatabase(name = env.DB_NAME): Promise<void> {
  const conn = await serverConnection();
  try {
    await conn.query(`DROP DATABASE IF EXISTS \`${name}\``);
  } finally {
    await conn.end();
  }
}

/** Split a migration file into statements. Migrations must not contain procedures/triggers. */
function splitStatements(sql: string): string[] {
  return sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Apply every not-yet-applied migration in filename order. Each file is recorded in schema_migrations. */
export async function runMigrations(log: (msg: string) => void = console.log): Promise<string[]> {
  const conn = await serverConnection(env.DB_NAME);
  const applied: string[] = [];
  try {
    await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name VARCHAR(191) NOT NULL PRIMARY KEY,
      applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    const [rows] = await conn.query<mysql.RowDataPacket[]>('SELECT name FROM schema_migrations');
    const done = new Set(rows.map((r) => r.name as string));
    const files = (await fs.readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();

    for (const file of files) {
      if (done.has(file)) continue;
      const sql = await fs.readFile(path.join(migrationsDir, file), 'utf8');
      log(`Applying migration ${file} ...`);
      // DDL auto-commits in MySQL, so a failed migration must be fixed and the DB reset manually.
      for (const statement of splitStatements(sql)) {
        await conn.query(statement);
      }
      await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
      applied.push(file);
    }
    if (applied.length === 0) log('Database schema is up to date.');
    return applied;
  } finally {
    await conn.end();
  }
}
