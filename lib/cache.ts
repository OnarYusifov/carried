import { promises as fs } from "fs";
import path from "path";

/**
 * Dead-simple filesystem cache for raw Henrik match JSON, keyed by match_id.
 * Matches are SHARED between players, so this pays off across users.
 *
 * PROD NOTE: swap this for Redis / Postgres / Upstash KV before deploying
 * publicly — the filesystem is ephemeral on serverless platforms (Vercel).
 */
const DIR = path.join(process.cwd(), ".cache", "matches");

async function ensure() {
  await fs.mkdir(DIR, { recursive: true });
}

export async function getCached(matchId: string): Promise<unknown | null> {
  try {
    const raw = await fs.readFile(path.join(DIR, `${matchId}.json`), "utf-8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function setCached(matchId: string, data: unknown): Promise<void> {
  await ensure();
  await fs.writeFile(path.join(DIR, `${matchId}.json`), JSON.stringify(data), "utf-8");
}
