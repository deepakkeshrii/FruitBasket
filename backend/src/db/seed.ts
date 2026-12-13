import { seedDatabase } from './seedData.js';
import { closePool } from './pool.js';

try {
  await seedDatabase();
} catch (error) {
  console.error('Seeding failed:', error);
  process.exitCode = 1;
} finally {
  await closePool();
}
