import { databaseConfigured, query } from "@/lib/replay/db";

export interface CareerPlayerRecord {
  puuid: string;
  riot: string;
  region: string;
  profile?: unknown;
  updatedAt?: number;
}

export interface CareerProfileSnapshot<T> {
  data: T;
  updatedAt: number | null;
}

type Source = "henrik" | "redis-import";

export function careerDatabaseConfigured(): boolean {
  return databaseConfigured();
}

export async function readCareerMatch(matchId: string): Promise<unknown | null> {
  const result = await query<{ payload: unknown }>(
    "SELECT payload FROM career_match_payloads WHERE match_id = $1",
    [matchId],
  );
  return result.rows[0]?.payload ?? null;
}

export async function writeCareerMatch(
  matchId: string,
  payload: unknown,
  source: Source = "henrik",
): Promise<void> {
  await query(
    `INSERT INTO career_match_payloads(match_id, payload, source)
     VALUES ($1, $2::jsonb, $3)
     ON CONFLICT(match_id) DO UPDATE SET
       payload = CASE
         WHEN career_match_payloads.source = 'henrik' AND EXCLUDED.source = 'redis-import'
         THEN career_match_payloads.payload ELSE EXCLUDED.payload END,
       source = CASE
         WHEN career_match_payloads.source = 'henrik' AND EXCLUDED.source = 'redis-import'
         THEN career_match_payloads.source ELSE EXCLUDED.source
       END,
       last_seen_at = now()`,
    [matchId, JSON.stringify(payload), source],
  );
}

export async function upsertCareerPlayer(input: CareerPlayerRecord, source: Source = "henrik"): Promise<void> {
  await query(
    `INSERT INTO career_players(
       puuid, riot_id, region, account_profile, source, source_updated_at
     ) VALUES ($1, $2, $3, $4::jsonb, $5, $6)
     ON CONFLICT(puuid) DO UPDATE SET
       riot_id = EXCLUDED.riot_id,
       region = EXCLUDED.region,
       account_profile = COALESCE(EXCLUDED.account_profile, career_players.account_profile),
       source = CASE WHEN career_players.source = 'henrik' THEN career_players.source ELSE EXCLUDED.source END,
       source_updated_at = COALESCE(EXCLUDED.source_updated_at, career_players.source_updated_at),
       updated_at = now()`,
    [
      input.puuid,
      input.riot,
      input.region,
      input.profile === undefined ? null : JSON.stringify(input.profile),
      source,
      input.updatedAt ? new Date(input.updatedAt) : null,
    ],
  );
}

export async function readCareerPlayers(): Promise<CareerPlayerRecord[]> {
  const result = await query<{
    puuid: string;
    riot_id: string;
    region: string;
    account_profile: unknown | null;
    source_updated_at: Date | null;
  }>(
    `SELECT puuid, riot_id, region, account_profile, source_updated_at
     FROM career_players ORDER BY updated_at DESC`,
  );
  return result.rows.map((row) => ({
    puuid: row.puuid,
    riot: row.riot_id,
    region: row.region,
    ...(row.account_profile === null ? {} : { profile: row.account_profile }),
    ...(row.source_updated_at ? { updatedAt: row.source_updated_at.getTime() } : {}),
  }));
}

export async function writeCareerMmr(
  puuid: string,
  records: Record<string, string>,
  source: Source = "henrik",
): Promise<void> {
  const rows = Object.entries(records).flatMap(([matchId, serialized]) => {
    try {
      const record = JSON.parse(serialized) as Record<string, unknown>;
      return [{
        match_id: matchId,
        record,
        rr: integerOrNull(record.rr),
        elo: integerOrNull(record.elo),
        occurred_at: timestampOrNull(record.ts),
        rank: stringOrNull(record.rank),
        rank_icon: stringOrNull(record.rank_icon),
        refunded_rr: integerOrNull(record.refunded_rr),
        was_derank_protected: booleanOrNull(record.was_derank_protected),
      }];
    } catch {
      return [];
    }
  });
  if (!rows.length) return;

  await query(
    `INSERT INTO career_mmr_records(
       puuid, match_id, record, rr, elo, occurred_at, rank, rank_icon,
       refunded_rr, was_derank_protected, source
     )
     SELECT $1, item.match_id, item.record, item.rr, item.elo, item.occurred_at,
            item.rank, item.rank_icon, item.refunded_rr, item.was_derank_protected, $3
     FROM jsonb_to_recordset($2::jsonb) AS item(
       match_id text, record jsonb, rr integer, elo integer, occurred_at timestamptz,
       rank text, rank_icon text, refunded_rr integer, was_derank_protected boolean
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
       source = CASE WHEN career_mmr_records.source = 'henrik' THEN career_mmr_records.source ELSE EXCLUDED.source END,
       updated_at = now()`,
    [puuid, JSON.stringify(rows), source],
  );
}

export async function readCareerMmr(puuid: string): Promise<Record<string, string>> {
  const result = await query<{ match_id: string; record: unknown }>(
    `SELECT match_id, record FROM career_mmr_records
     WHERE puuid = $1 ORDER BY occurred_at DESC NULLS LAST, updated_at DESC`,
    [puuid],
  );
  return Object.fromEntries(result.rows.map((row) => [row.match_id, JSON.stringify(row.record)]));
}

export async function writeCareerProfile<T>(
  puuid: string,
  data: T,
  updatedAt: number,
  source: Source = "henrik",
): Promise<void> {
  await query(
    `INSERT INTO career_profile_snapshots(puuid, snapshot, source, source_updated_at)
     VALUES ($1, $2::jsonb, $3, $4)
     ON CONFLICT(puuid) DO UPDATE SET
       snapshot = EXCLUDED.snapshot,
       source = CASE WHEN career_profile_snapshots.source = 'henrik' THEN career_profile_snapshots.source ELSE EXCLUDED.source END,
       source_updated_at = EXCLUDED.source_updated_at,
       updated_at = now()`,
    [puuid, JSON.stringify(data), source, new Date(updatedAt)],
  );
}

export async function readCareerProfile<T>(puuid: string): Promise<CareerProfileSnapshot<T> | null> {
  const result = await query<{ snapshot: T; source_updated_at: Date | null }>(
    `SELECT snapshot, source_updated_at FROM career_profile_snapshots WHERE puuid = $1`,
    [puuid],
  );
  const row = result.rows[0];
  return row ? { data: row.snapshot, updatedAt: row.source_updated_at?.getTime() ?? null } : null;
}

function integerOrNull(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function timestampOrNull(value: unknown): string | null {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

function booleanOrNull(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}
