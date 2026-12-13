import { runMigrations } from './dbAdmin.js';

try {
  const applied = await runMigrations();
  console.log(`Migrations complete (${applied.length} applied).`);
} catch (error) {
  console.error('Migration failed:', error);
  process.exit(1);
}
