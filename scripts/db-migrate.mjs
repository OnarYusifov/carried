import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl && !process.env.PGHOST) {
  throw new Error("DATABASE_URL or PostgreSQL PG* connection variables are required.");
}

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDirectory = join(here, "..", "db", "migrations");
const pool = new pg.Pool({ ...(databaseUrl ? { connectionString: databaseUrl } : {}), max: 1 });
const migrationLockName = "carried-schema-migrations";
const lockClient = await pool.connect();

try {
  await lockClient.query("SELECT pg_advisory_lock(hashtext($1))", [migrationLockName]);
  await lockClient.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  const entries = (await readdir(migrationsDirectory))
    .filter((entry) => /^\d+.*\.sql$/.test(entry))
    .sort();
  for (const entry of entries) {
    const existing = await lockClient.query("SELECT 1 FROM schema_migrations WHERE version = $1", [entry]);
    if (existing.rowCount) continue;
    const sql = await readFile(join(migrationsDirectory, entry), "utf8");
    try {
      await lockClient.query("BEGIN");
      await lockClient.query(sql);
      await lockClient.query("INSERT INTO schema_migrations(version) VALUES ($1) ON CONFLICT DO NOTHING", [entry]);
      await lockClient.query("COMMIT");
      process.stdout.write(`Applied ${entry}\n`);
    } catch (error) {
      await lockClient.query("ROLLBACK");
      throw error;
    }
  }
} finally {
  await lockClient.query("SELECT pg_advisory_unlock(hashtext($1))", [migrationLockName]).catch(() => {});
  lockClient.release();
  await pool.end();
}
