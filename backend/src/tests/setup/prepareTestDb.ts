import './testEnv.js';
import { env } from '../../config/env.js';
import { createDatabase, dropDatabase, runMigrations } from '../../db/dbAdmin.js';
import { seedDatabase } from '../../db/seedData.js';
import { closePool } from '../../db/pool.js';

if (!env.DB_NAME.endsWith('_test')) {
  console.error(`Refusing to prepare a non-test database (${env.DB_NAME}).`);
  process.exit(1);
}
try {
  await dropDatabase();
  await createDatabase();
  await runMigrations(() => undefined);
  await seedDatabase();
} finally {
  await closePool();
}
