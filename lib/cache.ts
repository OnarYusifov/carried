import { promises as fs } from "fs";
import path from "path";
import Redis from "ioredis";
import type { PlayerProfileMeta } from "./types";

export type PlayerRegistryMeta = Omit<PlayerProfileMeta, "palette">;

export interface RegisteredPlayer {
  puuid: string;
  riot: string;
  region: string;
  profile?: PlayerRegistryMeta;
  updatedAt?: number;
}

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
const PROFILE_DIR = path.join(process.cwd(), ".cache", "profiles");
const PLAYER_FILE = path.join(process.cwd(), ".cache", "players.json");

let redis: Redis | null = null;
let initialized = false;

function getRedis(): Redis | null {
  if (initialized) return redis;
  initialized = true;
  // Career and match data may live in the long-running cache that predates the
  // replay-intake stack. Keep that cache independent from the queue Redis so a
  // deploy cannot silently replace players' history with an empty database.
  const url = process.env.CAREER_REDIS_URL || process.env.REDIS_URL;
  if (!url) return null;
  try {
    redis = new Redis(url, {
      maxRetriesPerRequest: 2,
      // Redis is started separately from the web process. Keep the first
      // commands until the connection reaches ready instead of rejecting a
      // freshly booted server with "Stream isn't writeable".
      enableOfflineQueue: true,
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

/**
 * Persistent per-player RR ledger. Henrik's mmr-history only exposes the last
 * ~10-20 ranked games, so we capture RR on every poll and never let it expire —
 * building a permanent record keyed `mmr:<puuid>` (hash field = match_id ->
 * JSON {rr, elo, ts, rank}). Redis only; no-op locally without REDIS_URL.
 */
export async function mergeMmr(puuid: string, records: Record<string, string>): Promise<void> {
  const r = getRedis();
  if (!r || !Object.keys(records).length) return;
  try {
    await r.hset(`mmr:${puuid}`, records);
  } catch {
    /* ignore */
  }
}

export async function getMmr(puuid: string): Promise<Record<string, string>> {
  const r = getRedis();
  if (!r) return {};
  try {
    return await r.hgetall(`mmr:${puuid}`);
  } catch {
    return {};
  }
}

/** Registry of every player we've seen, so a background job can keep polling
 *  their RR before it scrolls off Henrik's window. Hash `players`: puuid -> {riot,region}. */
export async function addPlayer(puuid: string, riot: string, region: string, profile?: PlayerRegistryMeta): Promise<void> {
  const record = { riot, region, profile, updatedAt: Date.now() };
  const r = getRedis();
  if (r) {
    try {
      await r.hset("players", { [puuid]: JSON.stringify(record) });
    } catch {
      /* ignore */
    }
    return;
  }
  try {
    await fs.mkdir(path.dirname(PLAYER_FILE), { recursive: true });
    let players: Record<string, Omit<RegisteredPlayer, "puuid">> = {};
    try { players = JSON.parse(await fs.readFile(PLAYER_FILE, "utf-8")); } catch { /* first write */ }
    players[puuid] = record;
    await fs.writeFile(PLAYER_FILE, JSON.stringify(players), "utf-8");
  } catch {
    /* ignore */
  }
}

export async function getPlayers(): Promise<RegisteredPlayer[]> {
  const r = getRedis();
  if (r) {
    try {
      const h = await r.hgetall("players");
      return Object.entries(h).map(([puuid, v]) => {
        const o = JSON.parse(v);
        return { puuid, riot: o.riot, region: o.region, profile: o.profile, updatedAt: o.updatedAt };
      });
    } catch {
      return [];
    }
  }
  try {
    const players = JSON.parse(await fs.readFile(PLAYER_FILE, "utf-8")) as Record<string, Omit<RegisteredPlayer, "puuid">>;
    return Object.entries(players).map(([puuid, value]) => ({ puuid, ...value }));
  } catch {
    return [];
  }
}

/** Latest complete analysis snapshot, keyed by the immutable Riot PUUID. */
export async function setProfile(puuid: string, data: unknown): Promise<void> {
  const updatedAt = Date.now();
  const r = getRedis();
  if (r) {
    try {
      await r.multi()
        .set(`profile:${puuid}`, JSON.stringify(data))
        .set(`profile:updated:${puuid}`, String(updatedAt))
        .exec();
    } catch {
      /* ignore */
    }
    return;
  }
  try {
    await fs.mkdir(PROFILE_DIR, { recursive: true });
    await fs.writeFile(path.join(PROFILE_DIR, `${puuid}.json`), JSON.stringify(data), "utf-8");
  } catch {
    /* ignore */
  }
}

export async function getProfile<T>(puuid: string): Promise<T | null> {
  const r = getRedis();
  if (r) {
    try {
      const value = await r.get(`profile:${puuid}`);
      return value ? JSON.parse(value) as T : null;
    } catch {
      return null;
    }
  }
  try {
    const value = await fs.readFile(path.join(PROFILE_DIR, `${puuid}.json`), "utf-8");
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

/** Returns the saved analysis and when it was last fully written. Older
 * entries without an explicit timestamp remain valid caches. */
export async function getProfileSnapshot<T>(puuid: string): Promise<{ data: T; updatedAt: number | null } | null> {
  const data = await getProfile<T>(puuid);
  if (!data) return null;

  const r = getRedis();
  if (r) {
    try {
      const updatedAt = Number(await r.get(`profile:updated:${puuid}`));
      return { data, updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : null };
    } catch {
      return { data, updatedAt: null };
    }
  }
  try {
    const stat = await fs.stat(path.join(PROFILE_DIR, `${puuid}.json`));
    return { data, updatedAt: stat.mtimeMs };
  } catch {
    return { data, updatedAt: null };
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
