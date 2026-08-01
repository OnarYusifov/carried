import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";

declare global {
  var carriedReplayPool: Pool | undefined;
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!databaseConfigured()) {
    throw new Error("DATABASE_URL or PostgreSQL PG* connection variables are required for replay platform operations.");
  }
  return new Pool({
    ...(connectionString ? { connectionString } : {}),
    max: Math.max(2, Number(process.env.DATABASE_POOL_MAX || "10")),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined,
  });
}

export function databaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL || process.env.PGHOST);
}

export function database(): Pool {
  if (process.env.NODE_ENV === "production") return (globalThis.carriedReplayPool ||= createPool());
  return (globalThis.carriedReplayPool ||= createPool());
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<QueryResult<T>> {
  return database().query<T>(text, values);
}

export async function transaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
