import { env } from '../config/env.js';
import { createDatabase, dropDatabase, runMigrations } from './dbAdmin.js';
import { seedDatabase } from './seedData.js';
import { closePool } from './pool.js';

if (env.isProduction) {
  console.error('Refusing to reset the database in production.');
  process.exit(1);
}

try {
  console.log(`Resetting database "${env.DB_NAME}" ...`);
  await dropDatabase();
  await createDatabase();
  await runMigrations();
  await seedDatabase();
  console.log('Database reset complete.');
} catch (error) {
  console.error('Reset failed:', error);
  process.exitCode = 1;
} finally {
  await closePool();
}
