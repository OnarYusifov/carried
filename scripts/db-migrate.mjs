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

try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  const entries = (await readdir(migrationsDirectory))
    .filter((entry) => /^\d+.*\.sql$/.test(entry))
    .sort();
  for (const entry of entries) {
    const existing = await pool.query("SELECT 1 FROM schema_migrations WHERE version = $1", [entry]);
    if (existing.rowCount) continue;
    const sql = await readFile(join(migrationsDirectory, entry), "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations(version) VALUES ($1) ON CONFLICT DO NOTHING", [entry]);
      await client.query("COMMIT");
      process.stdout.write(`Applied ${entry}\n`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
} finally {
  await pool.end();
}
