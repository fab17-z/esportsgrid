import pg from "pg";

const TEST_DB_URL = process.env.TEST_DATABASE_URL ?? "postgresql://esports:esports@localhost:5432/esportsgrid_test";

/** Creates the test database if needed, wipes it, and applies the real migrations. */
export default async function setup() {
  const url = new URL(TEST_DB_URL);
  const dbName = url.pathname.slice(1);
  if (!dbName.endsWith("_test")) throw new Error(`Refusing to wipe "${dbName}": test databases must end in _test`);

  const adminUrl = new URL(TEST_DB_URL);
  adminUrl.pathname = "/postgres";
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  const exists = await admin.query("select 1 from pg_database where datname = $1", [dbName]);
  if (exists.rowCount === 0) await admin.query(`create database "${dbName}"`);
  await admin.end();

  const client = new pg.Client({ connectionString: TEST_DB_URL });
  await client.connect();
  await client.query("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;");
  await client.end();

  process.env.DATABASE_URL = TEST_DB_URL;
  process.env.JWT_SECRET = "test-secret-test-secret-test-secret-123456";
  const { runMigrations } = await import("../src/db/migrate.js");
  await runMigrations();
  const { pool } = await import("../src/db/client.js");
  await pool.end();
}
