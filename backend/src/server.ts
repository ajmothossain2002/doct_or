import http from 'node:http';
import { createApp } from './app';
import { closeDatabasePool } from './config/database';
import { env } from './config/env';
import { runMigrations } from './database/migrate';
import { runSeeds } from './database/seed';

async function bootstrap(): Promise<void> {
  await runMigrations();
  await runSeeds();

  const app = createApp();
  const server: http.Server = app.listen(env.PORT, '0.0.0.0', () => {
    console.log(`Doctor ERP backend listening on port ${env.PORT} (${env.NODE_ENV})`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}. Shutting down gracefully...`);
    server.close(async () => {
      try {
        await closeDatabasePool();
        console.log('Database pool closed.');
        process.exit(0);
      } catch (err) {
        console.error('Error closing database pool:', err);
        process.exit(1);
      }
    });

    setTimeout(() => {
      console.error('Graceful shutdown timed out; forcing exit.');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  console.error('Backend startup failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
