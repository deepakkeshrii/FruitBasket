import { hub } from './realtime/hub.js';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { closePool, pool } from './db/pool.js';
import { sessionRepository } from './repositories/sessionRepository.js';

async function main() {
  try {
    await pool.query('SELECT 1');
  } catch (error) {
    console.error(
      `\nCannot connect to MySQL at ${env.DB_HOST}:${env.DB_PORT} (database "${env.DB_NAME}").\n` +
        'Start MySQL from the XAMPP Control Panel and run "npm run db:setup" first.\n',
      (error as Error).message,
    );
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`FruitBasket API listening on http://localhost:${env.PORT}/api/v1 (${env.NODE_ENV})`);
  });

  // Housekeeping: remove expired sessions hourly.
  const cleanup = setInterval(() => sessionRepository.deleteExpired().catch(() => undefined), 3600_000);
  cleanup.unref();

  const shutdown = async (signal: string) => {
    console.log(`${signal} received, shutting down...`);
    hub.closeAll(); // open event streams would otherwise keep the server from closing
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void main();
