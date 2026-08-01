import { promises as fs } from "fs";
import path from "path";
import Redis from "ioredis";
import type { PlayerProfileMeta } from "./types";
import {
  careerDatabaseConfigured,
  readCareerMatch,
  readCareerMmr,
  readCareerPlayers,
  readCareerProfile,
  upsertCareerPlayer,
  writeCareerMatch,
  writeCareerMmr,
  writeCareerProfile,
} from "./career/repository";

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
 * PostgreSQL is the durable system of record when configured. Redis remains a
 * hot cache and the non-destructive source for the one-time legacy backfill.
 * The filesystem fallback is only for local development. Cache/storage errors
 * never throw: a miss just means we re-fetch.
 */
const PREFIX = "m:";
const TTL_SECONDS = 60 * 60 * 24 * 90; // 90 days (matches are immutable)
const DIR = path.join(process.cwd(), ".cache", "matches");
const PROFILE_DIR = path.join(process.cwd(), ".cache", "profiles");
const PLAYER_FILE = path.join(process.cwd(), ".cache", "players.json");

let redis: Redis | null = null;
let initialized = false;
let careerDatabaseWarningShown = false;

function reportCareerDatabaseFailure(error: unknown): void {
  if (careerDatabaseWarningShown) return;
  careerDatabaseWarningShown = true;
  console.error("Career PostgreSQL persistence is unavailable; using the cache fallback:", error);
}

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
  if (careerDatabaseConfigured()) {
    try {
      const stored = await readCareerMatch(matchId);
      if (stored) return stored;
    } catch (error) {
      reportCareerDatabaseFailure(error);
    }
  }
  const r = getRedis();
  if (r) {
    try {
      const v = await r.get(PREFIX + matchId);
      if (!v) return null;
      const parsed = JSON.parse(v);
      if (careerDatabaseConfigured()) {
        await writeCareerMatch(matchId, parsed, "redis-import").catch(reportCareerDatabaseFailure);
      }
      return parsed;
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
 * JSON {rr, elo, ts, rank}). PostgreSQL is permanent; Redis is the hot copy.
 */
export async function mergeMmr(puuid: string, records: Record<string, string>): Promise<void> {
  if (!Object.keys(records).length) return;
  if (careerDatabaseConfigured()) {
    await writeCareerMmr(puuid, records).catch(reportCareerDatabaseFailure);
  }
  const r = getRedis();
  if (!r) return;
  try {
    await r.hset(`mmr:${puuid}`, records);
  } catch {
    /* ignore */
  }
}

export async function getMmr(puuid: string): Promise<Record<string, string>> {
  let durable: Record<string, string> = {};
  if (careerDatabaseConfigured()) {
    try {
      durable = await readCareerMmr(puuid);
    } catch (error) {
      reportCareerDatabaseFailure(error);
    }
  }
  const r = getRedis();
  if (!r) return durable;
  try {
    const cached = await r.hgetall(`mmr:${puuid}`);
    const missing = Object.fromEntries(Object.entries(cached).filter(([matchId]) => !(matchId in durable)));
    if (careerDatabaseConfigured() && Object.keys(missing).length) {
      await writeCareerMmr(puuid, missing, "redis-import").catch(reportCareerDatabaseFailure);
    }
    return { ...cached, ...durable };
  } catch {
    return durable;
  }
}

/** Registry of every player we've seen, so a background job can keep polling
 *  their RR before it scrolls off Henrik's window. Hash `players`: puuid -> {riot,region}. */
export async function addPlayer(puuid: string, riot: string, region: string, profile?: PlayerRegistryMeta): Promise<void> {
  const record = { riot, region, profile, updatedAt: Date.now() };
  if (careerDatabaseConfigured()) {
    await upsertCareerPlayer({ puuid, ...record }).catch(reportCareerDatabaseFailure);
  }
  const r = getRedis();
  if (r) {
    try {
      await r.hset("players", { [puuid]: JSON.stringify(record) });
    } catch {
      /* ignore */
    }
    return;
  }
  if (careerDatabaseConfigured()) return;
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
  let durable: RegisteredPlayer[] = [];
  if (careerDatabaseConfigured()) {
    try {
      durable = (await readCareerPlayers()) as RegisteredPlayer[];
    } catch (error) {
      reportCareerDatabaseFailure(error);
    }
  }
  const r = getRedis();
  if (r) {
    try {
      const h = await r.hgetall("players");
      const cached: RegisteredPlayer[] = Object.entries(h).flatMap(([puuid, v]) => {
        try {
          const o = JSON.parse(v) as Omit<RegisteredPlayer, "puuid">;
          if (typeof o.riot !== "string" || typeof o.region !== "string") return [];
          return [{ puuid, ...o }];
        } catch {
          return [];
        }
      });
      const merged = new Map(cached.map((player) => [player.puuid, player]));
      for (const player of durable) {
        const existing = merged.get(player.puuid);
        if (!existing || (player.updatedAt || 0) >= (existing.updatedAt || 0)) merged.set(player.puuid, player);
      }
      return [...merged.values()];
    } catch {
      return durable;
    }
  }
  if (durable.length || careerDatabaseConfigured()) return durable;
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
  if (careerDatabaseConfigured()) {
    await writeCareerProfile(puuid, data, updatedAt).catch(reportCareerDatabaseFailure);
  }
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
  if (careerDatabaseConfigured()) return;
  try {
    await fs.mkdir(PROFILE_DIR, { recursive: true });
    await fs.writeFile(path.join(PROFILE_DIR, `${puuid}.json`), JSON.stringify(data), "utf-8");
  } catch {
    /* ignore */
  }
}

export async function getProfile<T>(puuid: string): Promise<T | null> {
  return (await getProfileSnapshot<T>(puuid))?.data ?? null;
}

/** Returns the saved analysis and when it was last fully written. Older
 * entries without an explicit timestamp remain valid caches. */
export async function getProfileSnapshot<T>(puuid: string): Promise<{ data: T; updatedAt: number | null } | null> {
  let durable: { data: T; updatedAt: number | null } | null = null;
  if (careerDatabaseConfigured()) {
    try {
      durable = await readCareerProfile<T>(puuid);
    } catch (error) {
      reportCareerDatabaseFailure(error);
    }
  }
  const r = getRedis();
  if (r) {
    try {
      const [value, timestamp] = await r.mget(`profile:${puuid}`, `profile:updated:${puuid}`);
      const parsedTimestamp = Number(timestamp);
      const cached = value ? {
        data: JSON.parse(value) as T,
        updatedAt: Number.isFinite(parsedTimestamp) && parsedTimestamp > 0 ? parsedTimestamp : null,
      } : null;
      if (cached && careerDatabaseConfigured() && isNewerSnapshot(cached, durable)) {
        await writeCareerProfile(puuid, cached.data, cached.updatedAt || Date.now(), "redis-import")
          .catch(reportCareerDatabaseFailure);
        return cached;
      }
      return durable || cached;
    } catch {
      return durable;
    }
  }
  if (durable || careerDatabaseConfigured()) return durable;
  try {
    const value = await fs.readFile(path.join(PROFILE_DIR, `${puuid}.json`), "utf-8");
    const stat = await fs.stat(path.join(PROFILE_DIR, `${puuid}.json`));
    return { data: JSON.parse(value) as T, updatedAt: stat.mtimeMs };
  } catch {
    return null;
  }
}

function isNewerSnapshot<T>(
  candidate: { data: T; updatedAt: number | null },
  current: { data: T; updatedAt: number | null } | null,
): boolean {
  if (!current) return true;
  if (candidate.updatedAt === null) return false;
  return current.updatedAt === null || candidate.updatedAt > current.updatedAt;
}

export async function setCached(matchId: string, data: unknown): Promise<void> {
  if (careerDatabaseConfigured()) {
    await writeCareerMatch(matchId, data).catch(reportCareerDatabaseFailure);
  }
  const r = getRedis();
  if (r) {
    try {
      await r.set(PREFIX + matchId, JSON.stringify(data), "EX", TTL_SECONDS);
    } catch {
      /* ignore cache write failures */
    }
    return;
  }
  if (careerDatabaseConfigured()) return;
  try {
    await fs.mkdir(DIR, { recursive: true });
    await fs.writeFile(path.join(DIR, `${matchId}.json`), JSON.stringify(data), "utf-8");
  } catch {
    /* ignore */
  }
}
