import { promises as fs } from "fs";
import path from "path";
import Redis from "ioredis";

/**
 * Cache for raw Henrik match JSON, keyed by match_id. Matches are SHARED
 * between players, so this pays off across users.
 *
 * Uses Redis when REDIS_URL is set (production — survives redeploys, shared
 * across instances). Falls back to the filesystem for local dev. Cache errors
 * never throw: a miss just means we re-fetch.
 */
const PREFIX = "m:";
const TTL_SECONDS = 60 * 60 * 24 * 90; // 90 days (matches are immutable)
const DIR = path.join(process.cwd(), ".cache", "matches");

let redis: Redis | null = null;
let initialized = false;

function getRedis(): Redis | null {
  if (initialized) return redis;
  initialized = true;
  const url = process.env.REDIS_URL;
  if (!url) return null;
  try {
    redis = new Redis(url, {
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
    });
    redis.on("error", () => {}); // swallow transient errors; we degrade to no-cache
  } catch {
    redis = null;
  }
  return redis;
}

export async function getCached(matchId: string): Promise<unknown | null> {
  const r = getRedis();
  if (r) {
    try {
      const v = await r.get(PREFIX + matchId);
      return v ? JSON.parse(v) : null;
    } catch {
      return null;
    }
  }
  try {
    const raw = await fs.readFile(path.join(DIR, `${matchId}.json`), "utf-8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function setCached(matchId: string, data: unknown): Promise<void> {
  const r = getRedis();
  if (r) {
    try {
      await r.set(PREFIX + matchId, JSON.stringify(data), "EX", TTL_SECONDS);
    } catch {
      /* ignore cache write failures */
    }
    return;
  }
  try {
    await fs.mkdir(DIR, { recursive: true });
    await fs.writeFile(path.join(DIR, `${matchId}.json`), JSON.stringify(data), "utf-8");
  } catch {
    /* ignore */
  }
}
