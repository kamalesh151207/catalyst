import { createApp } from './app.js';
import { env } from './config/env.js';
import { runMigrations } from './database/migrate.js';
import { pool } from './database/pool.js';
import { validateGeminiConfiguration } from './services/gemini.service.js';

async function bootstrap() {
  await runMigrations();
  validateGeminiConfiguration();

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`[ECHO API] Listening on http://localhost:${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async () => {
    console.log('[ECHO API] Shutting down gracefully...');
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[ECHO API] Failed to start:', err);
  process.exit(1);
});

