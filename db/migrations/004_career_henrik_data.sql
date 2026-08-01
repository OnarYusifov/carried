-- Durable system of record for the Henrik-backed career product. Redis remains
-- a hot cache and queue, but immutable match payloads, player identity, RR
-- history, and the latest computed profile snapshot must survive Redis loss.

CREATE TABLE IF NOT EXISTS career_players (
  puuid text PRIMARY KEY,
  riot_id text NOT NULL,
  region text NOT NULL,
  account_profile jsonb,
  source text NOT NULL DEFAULT 'henrik' CHECK (source IN ('henrik', 'redis-import')),
  source_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS career_players_riot_id_idx ON career_players(lower(riot_id));

CREATE TABLE IF NOT EXISTS career_match_payloads (
  match_id text PRIMARY KEY,
  payload jsonb NOT NULL,
  source text NOT NULL DEFAULT 'henrik' CHECK (source IN ('henrik', 'redis-import')),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS career_match_payloads_last_seen_idx
  ON career_match_payloads(last_seen_at DESC);

CREATE TABLE IF NOT EXISTS career_mmr_records (
  puuid text NOT NULL,
  match_id text NOT NULL,
  record jsonb NOT NULL,
  rr integer,
  elo integer,
  occurred_at timestamptz,
  rank text,
  rank_icon text,
  refunded_rr integer,
  was_derank_protected boolean,
  source text NOT NULL DEFAULT 'henrik' CHECK (source IN ('henrik', 'redis-import')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(puuid, match_id)
);
CREATE INDEX IF NOT EXISTS career_mmr_records_player_time_idx
  ON career_mmr_records(puuid, occurred_at DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS career_profile_snapshots (
  puuid text PRIMARY KEY,
  snapshot jsonb NOT NULL,
  source text NOT NULL DEFAULT 'henrik' CHECK (source IN ('henrik', 'redis-import')),
  source_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS career_redis_import_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_fingerprint text NOT NULL,
  import_version integer NOT NULL,
  status text NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
  stats jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_detail text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS career_redis_import_runs_lookup_idx
  ON career_redis_import_runs(source_fingerprint, import_version, status, started_at DESC);

