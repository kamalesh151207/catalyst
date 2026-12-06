import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations');

export async function runMigrations(): Promise<string[]> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const files = (await fs.readdir(MIGRATIONS_DIR))
    .filter((f) => f.endsWith('.up.sql'))
    .sort();

  const appliedRes = await pool.query<{ version: string }>('SELECT version FROM schema_migrations');
  const applied = new Set(appliedRes.rows.map((r) => r.version));
  const newlyApplied: string[] = [];

  for (const file of files) {
    const version = file.replace('.up.sql', '');
    if (applied.has(version)) continue;

    const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version]);
      await client.query('COMMIT');
      newlyApplied.push(version);
      console.log(`[Migrate] Applied ${version}`);
    } catch (err) {
      await client.query('ROLLBACK');
      console.error(`[Migrate] Failed ${version}:`, err);
      throw err;
    } finally {
      client.release();
    }
  }

  return newlyApplied;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runMigrations()
    .then((applied) => {
      console.log(
        applied.length > 0
          ? `[Migrate] Completed ${applied.length} migration(s).`
          : '[Migrate] Database already up to date.'
      );
      return pool.end();
    })
    .catch(async (err) => {
      console.error('[Migrate] Fatal error:', err);
      await pool.end();
      process.exit(1);
    });
}

