import { createHash } from "node:crypto";
import Redis from "ioredis";
import pg from "pg";

const importVersion = 1;
const redisUrl = process.env.CAREER_REDIS_URL;
const databaseUrl = process.env.DATABASE_URL;

if (!redisUrl) {
  process.stdout.write("CAREER_REDIS_URL is empty; legacy career import skipped.\n");
} else if (!databaseUrl && !process.env.PGHOST) {
  throw new Error("DATABASE_URL or PostgreSQL PG* connection variables are required.");
} else {
  await importCareerCache();
}

async function importCareerCache() {
  const pool = new pg.Pool({ ...(databaseUrl ? { connectionString: databaseUrl } : {}), max: 2 });
  const redis = new Redis(redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: 3,
    enableOfflineQueue: false,
  });
  const fingerprint = sourceFingerprint(redisUrl);
  const stats = {
    matches: 0,
    players: 0,
    mmrRecords: 0,
    profiles: 0,
    invalidRecords: 0,
  };
  let runId = null;

  try {
    await redis.connect();
    await pool.query("SELECT pg_advisory_lock(hashtext('carried-career-redis-import'))");
    const completed = await pool.query(
      `SELECT 1 FROM career_redis_import_runs
       WHERE source_fingerprint = $1 AND import_version = $2 AND status = 'completed'
       LIMIT 1`,
      [fingerprint, importVersion],
    );
    if (completed.rowCount) {
      process.stdout.write("This Redis source has already been imported; no data changed.\n");
      return;
    }

    const created = await pool.query(
      `INSERT INTO career_redis_import_runs(source_fingerprint, import_version, status)
       VALUES ($1, $2, 'running') RETURNING id::text`,
      [fingerprint, importVersion],
    );
    runId = created.rows[0].id;

    await importMatches(redis, pool, stats);
    await importPlayers(redis, pool, stats);
    await importMmr(redis, pool, stats);
    await importProfiles(redis, pool, stats);

    await pool.query(
      `UPDATE career_redis_import_runs
       SET status = 'completed', stats = $2::jsonb, finished_at = now()
       WHERE id = $1`,
      [runId, JSON.stringify(stats)],
    );
    process.stdout.write(`Legacy career import completed: ${JSON.stringify(stats)}\n`);
  } catch (error) {
    if (runId) {
      await pool.query(
        `UPDATE career_redis_import_runs
         SET status = 'failed', stats = $2::jsonb, error_detail = $3, finished_at = now()
         WHERE id = $1`,
        [runId, JSON.stringify(stats), error instanceof Error ? error.message.slice(0, 2000) : "Unknown import error"],
      ).catch(() => {});
    }
    throw error;
  } finally {
    await pool.query("SELECT pg_advisory_unlock(hashtext('carried-career-redis-import'))").catch(() => {});
    redis.disconnect();
    await pool.end();
  }
}

async function importMatches(redis, pool, stats) {
  await scanKeys(redis, "m:*", 20, async (keys) => {
    const values = await redis.mget(keys);
    const rows = [];
    for (let index = 0; index < keys.length; index++) {
      const value = values[index];
      try {
        if (!value) continue;
        rows.push({ match_id: keys[index].slice(2), payload: JSON.parse(value) });
      } catch {
        stats.invalidRecords++;
      }
    }
    if (!rows.length) return;
    await pool.query(
      `INSERT INTO career_match_payloads(match_id, payload, source)
       SELECT item.match_id, item.payload, 'redis-import'
       FROM jsonb_to_recordset($1::jsonb) AS item(match_id text, payload jsonb)
       ON CONFLICT(match_id) DO UPDATE SET
         payload = EXCLUDED.payload,
         source = EXCLUDED.source,
         last_seen_at = now()
       WHERE career_match_payloads.source <> 'henrik'`,
      [JSON.stringify(rows)],
    );
    stats.matches += rows.length;
  });
}

async function importPlayers(redis, pool, stats) {
  let cursor = "0";
  do {
    const [nextCursor, entries] = await redis.hscan("players", cursor, "COUNT", 100);
    cursor = nextCursor;
    const rows = [];
    for (let index = 0; index < entries.length; index += 2) {
      try {
        const puuid = entries[index];
        const value = JSON.parse(entries[index + 1]);
        if (!puuid || typeof value.riot !== "string" || typeof value.region !== "string") {
          stats.invalidRecords++;
          continue;
        }
        rows.push({
          puuid,
          riot_id: value.riot,
          region: value.region,
          account_profile: value.profile ?? null,
          source_updated_at: finiteDate(value.updatedAt),
        });
      } catch {
        stats.invalidRecords++;
      }
    }
    if (!rows.length) continue;
    await pool.query(
      `INSERT INTO career_players(puuid, riot_id, region, account_profile, source, source_updated_at)
       SELECT item.puuid, item.riot_id, item.region, item.account_profile, 'redis-import', item.source_updated_at
       FROM jsonb_to_recordset($1::jsonb) AS item(
         puuid text, riot_id text, region text, account_profile jsonb, source_updated_at timestamptz
       )
       ON CONFLICT(puuid) DO UPDATE SET
         riot_id = EXCLUDED.riot_id,
         region = EXCLUDED.region,
         account_profile = COALESCE(EXCLUDED.account_profile, career_players.account_profile),
         source = CASE WHEN career_players.source = 'henrik' THEN career_players.source ELSE EXCLUDED.source END,
         source_updated_at = COALESCE(EXCLUDED.source_updated_at, career_players.source_updated_at),
         updated_at = now()
       WHERE career_players.source <> 'henrik'
         AND (
           career_players.source_updated_at IS NULL
           OR (
             EXCLUDED.source_updated_at IS NOT NULL
             AND EXCLUDED.source_updated_at >= career_players.source_updated_at
           )
         )`,
      [JSON.stringify(rows)],
    );
    stats.players += rows.length;
  } while (cursor !== "0");
}

async function importMmr(redis, pool, stats) {
  await scanKeys(redis, "mmr:*", 1, async ([key]) => {
    const puuid = key.slice(4);
    let cursor = "0";
    do {
      const [nextCursor, entries] = await redis.hscan(key, cursor, "COUNT", 250);
      cursor = nextCursor;
      const rows = [];
      for (let index = 0; index < entries.length; index += 2) {
        try {
          const matchId = entries[index];
          const record = JSON.parse(entries[index + 1]);
          rows.push({
            puuid,
            match_id: matchId,
            record,
            rr: integerOrNull(record.rr),
            elo: integerOrNull(record.elo),
            occurred_at: secondsDate(record.ts),
            rank: stringOrNull(record.rank),
            rank_icon: stringOrNull(record.rank_icon),
            refunded_rr: integerOrNull(record.refunded_rr),
            was_derank_protected: typeof record.was_derank_protected === "boolean" ? record.was_derank_protected : null,
          });
        } catch {
          stats.invalidRecords++;
        }
      }
      if (!rows.length) continue;
      await pool.query(
        `INSERT INTO career_mmr_records(
           puuid, match_id, record, rr, elo, occurred_at, rank, rank_icon,
           refunded_rr, was_derank_protected, source
         )
         SELECT item.puuid, item.match_id, item.record, item.rr, item.elo,
                item.occurred_at, item.rank, item.rank_icon, item.refunded_rr,
                item.was_derank_protected, 'redis-import'
         FROM jsonb_to_recordset($1::jsonb) AS item(
           puuid text, match_id text, record jsonb, rr integer, elo integer,
           occurred_at timestamptz, rank text, rank_icon text, refunded_rr integer,
           was_derank_protected boolean
         )
         ON CONFLICT(puuid, match_id) DO UPDATE SET
           record = EXCLUDED.record,
           rr = EXCLUDED.rr,
           elo = EXCLUDED.elo,
           occurred_at = EXCLUDED.occurred_at,
           rank = EXCLUDED.rank,
           rank_icon = EXCLUDED.rank_icon,
           refunded_rr = EXCLUDED.refunded_rr,
           was_derank_protected = EXCLUDED.was_derank_protected,
           source = EXCLUDED.source,
           updated_at = now()
         WHERE career_mmr_records.source <> 'henrik'`,
        [JSON.stringify(rows)],
      );
      stats.mmrRecords += rows.length;
    } while (cursor !== "0");
  });
}

async function importProfiles(redis, pool, stats) {
  await scanKeys(redis, "profile:*", 25, async (keys) => {
    const profileKeys = keys.filter((key) => !key.startsWith("profile:updated:"));
    if (!profileKeys.length) return;
    const pipeline = redis.pipeline();
    for (const key of profileKeys) {
      const puuid = key.slice("profile:".length);
      pipeline.get(key);
      pipeline.get(`profile:updated:${puuid}`);
    }
    const results = await pipeline.exec();
    const rows = [];
    for (let index = 0; index < profileKeys.length; index++) {
      try {
        const value = results?.[index * 2]?.[1];
        const updatedAt = results?.[index * 2 + 1]?.[1];
        if (typeof value !== "string") continue;
        rows.push({
          puuid: profileKeys[index].slice("profile:".length),
          snapshot: JSON.parse(value),
          source_updated_at: finiteDate(updatedAt) || new Date().toISOString(),
        });
      } catch {
        stats.invalidRecords++;
      }
    }
    if (!rows.length) return;
    await pool.query(
      `INSERT INTO career_profile_snapshots(puuid, snapshot, source, source_updated_at)
       SELECT item.puuid, item.snapshot, 'redis-import', item.source_updated_at
       FROM jsonb_to_recordset($1::jsonb) AS item(
         puuid text, snapshot jsonb, source_updated_at timestamptz
       )
       ON CONFLICT(puuid) DO UPDATE SET
         snapshot = CASE
           WHEN career_profile_snapshots.source = 'henrik'
             AND career_profile_snapshots.source_updated_at >= EXCLUDED.source_updated_at
           THEN career_profile_snapshots.snapshot ELSE EXCLUDED.snapshot END,
         source = CASE WHEN career_profile_snapshots.source = 'henrik' THEN career_profile_snapshots.source ELSE EXCLUDED.source END,
         source_updated_at = GREATEST(career_profile_snapshots.source_updated_at, EXCLUDED.source_updated_at),
         updated_at = now()`,
      [JSON.stringify(rows)],
    );
    stats.profiles += rows.length;
  });
}

async function scanKeys(redis, pattern, batchSize, operation) {
  let cursor = "0";
  do {
    const [nextCursor, keys] = await redis.scan(cursor, "MATCH", pattern, "COUNT", Math.max(100, batchSize));
    cursor = nextCursor;
    for (let index = 0; index < keys.length; index += batchSize) {
      await operation(keys.slice(index, index + batchSize));
    }
  } while (cursor !== "0");
}

function sourceFingerprint(value) {
  const parsed = new URL(value);
  const identity = `${parsed.protocol}//${parsed.username}@${parsed.hostname}:${parsed.port || "default"}${parsed.pathname}`;
  return createHash("sha256").update(identity).digest("hex");
}

function finiteDate(value) {
  const milliseconds = Number(value);
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return null;
  const date = new Date(milliseconds);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function secondsDate(value) {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function integerOrNull(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

function stringOrNull(value) {
  return typeof value === "string" && value ? value : null;
}
