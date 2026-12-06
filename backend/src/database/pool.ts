import pg from 'pg';
import { env } from '../config/env.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: env.databaseUrl,
  ssl:
    env.pgSslMode === 'require' || env.pgSslMode === 'verify-full'
      ? { rejectUnauthorized: env.pgSslMode === 'verify-full' }
      : false,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  console.error('[DB] Unexpected idle client error:', err.message);
});

let pgvectorChecked = false;
let pgvectorAvailable = false;

export async function hasPgVector(): Promise<boolean> {
  if (pgvectorChecked) return pgvectorAvailable;
  try {
    const res = await pool.query<{ exists: boolean }>(
      "SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') AS exists"
    );
    pgvectorAvailable = Boolean(res.rows[0]?.exists);
  } catch {
    pgvectorAvailable = false;
  }
  pgvectorChecked = true;
  return pgvectorAvailable;
}

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<pg.QueryResult<T>> {
  return pool.query<T>(text, params);
}

/**
 * Execute work inside a PostgreSQL transaction with optional organization RLS context.
 */
export async function withTransaction<T>(
  fn: (client: pg.PoolClient) => Promise<T>,
  organizationId?: string | null
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (organizationId) {
      await client.query("SELECT set_config('app.current_organization_id', $1, true)", [
        organizationId,
      ]);
    }
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Execute an org-scoped query with RLS session variable set inside a transaction.
 */
export async function queryOrg<T extends pg.QueryResultRow = pg.QueryResultRow>(
  organizationId: string,
  text: string,
  params: unknown[] = []
): Promise<pg.QueryResult<T>> {
  return withTransaction(async (client) => {
    return client.query<T>(text, params);
  }, organizationId);
}

