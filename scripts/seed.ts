/**
 * Applies schema.sql + seed.sql to the database at DATABASE_URL.
 *
 * - Creates the target database if it does not exist yet (via the `postgres`
 *   maintenance database), so `npm run db:seed` works on a fresh PostgreSQL.
 * - Uses the simple query protocol (no bind parameters) so the full .sql files
 *   execute as-is — same files work with psql, Docker, or any SQL client.
 *
 * Usage: npm run db:seed
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client, Pool } from "pg";

function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set. Copy .env.example to .env and adjust it.");
    process.exit(1);
  }
  return url;
}

const DATABASE_URL = getDatabaseUrl();

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

async function ensureDatabase(): Promise<void> {
  const url = new URL(DATABASE_URL);
  const dbName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!dbName) throw new Error("DATABASE_URL must include a database name");

  try {
    const probe = new Client({ connectionString: DATABASE_URL });
    await probe.connect();
    await probe.end();
    return;
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code !== "3D000") throw err; // not "database does not exist"
  }

  url.pathname = "/postgres";
  const admin = new Client({ connectionString: url.toString() });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${quoteIdent(dbName)}`);
  await admin.end();
  console.log(`Created database ${quoteIdent(dbName)}`);
}

async function main(): Promise<void> {
  await ensureDatabase();

  const schemaPath = resolve(process.cwd(), "schema.sql");
  const seedPath = resolve(process.cwd(), "seed.sql");

  let seedSql: string;
  try {
    seedSql = readFileSync(seedPath, "utf8");
  } catch {
    console.error("seed.sql not found — run `npm run db:gen` first to generate it.");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: DATABASE_URL, max: 1 });
  try {
    console.log("Applying schema.sql ...");
    await pool.query(readFileSync(schemaPath, "utf8"));
    console.log("Applying seed.sql ...");
    await pool.query(seedSql);

    const counts = await pool.query<{
      workspaces: string;
      suites: string;
      sessions: string;
      timeseries: string;
      transactions: string;
      slas: string;
      checks: string;
      errors: string;
    }>(
      `SELECT (SELECT count(*) FROM workspaces) AS workspaces,
              (SELECT count(*) FROM test_suites) AS suites,
              (SELECT count(*) FROM test_sessions) AS sessions,
              (SELECT count(*) FROM session_timeseries) AS timeseries,
              (SELECT count(*) FROM session_transactions) AS transactions,
              (SELECT count(*) FROM session_slas) AS slas,
              (SELECT count(*) FROM session_checks) AS checks,
              (SELECT count(*) FROM session_errors) AS errors`,
    );
    console.log("Seed complete:", counts.rows[0]);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Seeding failed:", err);
  process.exit(1);
});