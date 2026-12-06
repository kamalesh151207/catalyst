import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations');

export async function rollbackLastMigration(): Promise<string | null> {
  const res = await pool.query<{ version: string }>(
    'SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1'
  );
  const last = res.rows[0]?.version;
  if (!last) {
    console.log('[Rollback] No applied migrations to roll back.');
    return null;
  }

  const downFile = path.join(MIGRATIONS_DIR, `${last}.down.sql`);
  const sql = await fs.readFile(downFile, 'utf8');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('DELETE FROM schema_migrations WHERE version = $1', [last]);
    await client.query('COMMIT');
    console.log(`[Rollback] Rolled back ${last}`);
    return last;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  rollbackLastMigration()
    .then(() => pool.end())
    .catch(async (err) => {
      console.error('[Rollback] Error:', err);
      await pool.end();
      process.exit(1);
    });
}

