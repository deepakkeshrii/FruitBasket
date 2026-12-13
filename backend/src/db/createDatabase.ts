import { env } from '../config/env.js';
import { createDatabase } from './dbAdmin.js';

try {
  await createDatabase();
  console.log(`Database "${env.DB_NAME}" is ready on ${env.DB_HOST}:${env.DB_PORT}.`);
} catch (error) {
  console.error('Could not create the database. Is MySQL/MariaDB running in XAMPP?', error);
  process.exit(1);
}
