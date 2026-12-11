import pg, { Pool, type QueryResultRow } from "pg";

// PostgreSQL returns NUMERIC and BIGINT as strings by default; parse them into
// numbers so API responses are JSON-native. Values here are well within
// Number.MAX_SAFE_INTEGER, so precision is not a concern.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => (v === null ? null : parseFloat(v)));
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => (v === null ? null : Number(v)));

const globalForDb = globalThis as unknown as { __k6PortalPool?: Pool };

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env and adjust it.");
  }
  return new Pool({ connectionString, max: 10, idleTimeoutMillis: 30_000 });
}

// Reuse the pool across hot reloads in development.
export const pool: Pool = globalForDb.__k6PortalPool ?? createPool();
if (process.env.NODE_ENV !== "production") {
  globalForDb.__k6PortalPool = pool;
}

/** Run a parameterized query and return typed rows. */
export async function dbQuery<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const res = await pool.query(text, params);
  return res.rows as T[];
}

/** Run a parameterized query and return the first row, or null. */
export async function dbQueryOne<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await dbQuery<T>(text, params);
  return rows[0] ?? null;
}