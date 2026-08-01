CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'tester' CHECK (role IN ('tester', 'reviewer', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  role text NOT NULL DEFAULT 'tester' CHECK (role IN ('tester', 'reviewer', 'admin')),
  invited_by uuid REFERENCES users(id),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS invitations_active_email_idx
  ON invitations (lower(email)) WHERE accepted_at IS NULL AND revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS login_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);

CREATE TABLE IF NOT EXISTS riot_account_links (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  puuid text NOT NULL UNIQUE,
  game_name text NOT NULL,
  tag_line text NOT NULL,
  region text,
  opted_in_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS replay_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label text,
  source text NOT NULL DEFAULT 'browser-folder' CHECK (source IN ('browser-folder', 'single-file', 'admin-fixture')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS replay_uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  batch_id uuid REFERENCES replay_batches(id) ON DELETE SET NULL,
  original_filename text NOT NULL,
  object_key text NOT NULL UNIQUE,
  multipart_upload_id text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  sha256 text CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  state text NOT NULL DEFAULT 'uploading' CHECK (state IN ('uploading', 'completed', 'aborted', 'expired')),
  completed_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS replay_uploads_user_created_idx ON replay_uploads(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS replay_uploads_sha_idx ON replay_uploads(sha256) WHERE sha256 IS NOT NULL;
CREATE INDEX IF NOT EXISTS replay_uploads_expiry_idx ON replay_uploads(expires_at, state);

CREATE TABLE IF NOT EXISTS replay_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  upload_id uuid NOT NULL REFERENCES replay_uploads(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  priority text NOT NULL DEFAULT 'fresh' CHECK (priority IN ('fresh', 'reprocess', 'backfill')),
  state text NOT NULL DEFAULT 'validating' CHECK (state IN (
    'uploading', 'validating', 'queued', 'parsing', 'normalizing', 'analyzing',
    'reconciling', 'ingested', 'ready', 'quarantined', 'unsupported', 'failed', 'expired'
  )),
  target_schema_version text NOT NULL,
  parser_commit text NOT NULL,
  attempt integer NOT NULL DEFAULT 0,
  progress numeric(5,4) NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 1),
  stage text,
  replay_build text,
  game_patch text,
  match_id uuid,
  error_code text,
  error_detail text,
  worker_id text,
  lease_expires_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS replay_jobs_user_created_idx ON replay_jobs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS replay_jobs_state_priority_idx ON replay_jobs(state, priority, created_at);
CREATE INDEX IF NOT EXISTS replay_jobs_match_idx ON replay_jobs(match_id) WHERE match_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS replay_artifacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES replay_jobs(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('source', 'normalized', 'timeline', 'report', 'manifest', 'review-fixture')),
  schema_version text,
  object_key text NOT NULL,
  sha256 text CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes bigint NOT NULL DEFAULT 0,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (job_id, kind, schema_version)
);
CREATE INDEX IF NOT EXISTS replay_artifacts_expiry_idx ON replay_artifacts(expires_at)
  WHERE expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS replay_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL UNIQUE REFERENCES replay_jobs(id) ON DELETE CASCADE,
  match_id uuid NOT NULL,
  schema_version text NOT NULL,
  parser_commit text NOT NULL,
  game_patch text,
  quality_status text NOT NULL CHECK (quality_status IN ('complete', 'partial', 'limited', 'unsupported')),
  capabilities jsonb NOT NULL DEFAULT '{}'::jsonb,
  report jsonb NOT NULL,
  generated_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS replay_reports_match_idx ON replay_reports(match_id, created_at DESC);

CREATE TABLE IF NOT EXISTS replay_report_access (
  report_id uuid NOT NULL REFERENCES replay_reports(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_level text NOT NULL DEFAULT 'anonymous' CHECK (access_level IN ('anonymous', 'owner', 'reviewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(report_id, user_id)
);

CREATE TABLE IF NOT EXISTS replay_player_identities (
  report_id uuid NOT NULL REFERENCES replay_reports(id) ON DELETE CASCADE,
  subject text NOT NULL,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  puuid text,
  game_name text,
  tag_line text,
  opted_in boolean NOT NULL DEFAULT false,
  match_alias text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(report_id, subject)
);

CREATE TABLE IF NOT EXISTS replay_metric_definitions (
  metric_id text NOT NULL,
  definition_version text NOT NULL,
  registry_version text NOT NULL,
  domain text NOT NULL,
  unit text NOT NULL,
  release_gate text NOT NULL,
  aggregation text NOT NULL,
  definition jsonb NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(metric_id, definition_version)
);

CREATE TABLE IF NOT EXISTS replay_metric_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES replay_reports(id) ON DELETE CASCADE,
  metric_id text NOT NULL,
  definition_version text NOT NULL,
  scope text NOT NULL CHECK (scope IN ('match.player', 'match.team', 'match')),
  subject text,
  team_id text,
  round_number integer,
  status text NOT NULL CHECK (status IN ('exact', 'derived', 'estimated', 'proxy', 'unavailable')),
  value double precision,
  numerator double precision,
  denominator double precision,
  sample_size integer NOT NULL DEFAULT 0,
  coverage double precision NOT NULL CHECK (coverage >= 0 AND coverage <= 1),
  confidence double precision CHECK (confidence >= 0 AND confidence <= 1),
  reason_code text,
  reason text,
  evidence_ids text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(metric_id, definition_version)
    REFERENCES replay_metric_definitions(metric_id, definition_version)
);
CREATE INDEX IF NOT EXISTS replay_metric_results_report_idx ON replay_metric_results(report_id, metric_id);

CREATE TABLE IF NOT EXISTS replay_evidence (
  id text NOT NULL,
  report_id uuid NOT NULL REFERENCES replay_reports(id) ON DELETE CASCADE,
  round_number integer NOT NULL,
  start_time_ms integer NOT NULL,
  end_time_ms integer NOT NULL,
  label text NOT NULL,
  event_ids text[] NOT NULL DEFAULT '{}',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(report_id, id)
);

CREATE TABLE IF NOT EXISTS replay_review_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid REFERENCES replay_reports(id) ON DELETE CASCADE,
  job_id uuid REFERENCES replay_jobs(id) ON DELETE CASCADE,
  metric_id text,
  category text NOT NULL CHECK (category IN ('source-discrepancy', 'metric-failure', 'parser-coverage', 'manual-sample', 'privacy')),
  severity text NOT NULL DEFAULT 'release-blocking' CHECK (severity IN ('info', 'warning', 'release-blocking')),
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'in-review', 'resolved', 'rejected')),
  summary text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  resolution text,
  resolved_by uuid REFERENCES users(id),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS replay_review_cases_state_idx ON replay_review_cases(state, severity, created_at);

CREATE TABLE IF NOT EXISTS replay_domain_releases (
  domain text NOT NULL,
  release_version text NOT NULL,
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'staging', 'approved', 'disabled')),
  automated_gate_report jsonb NOT NULL DEFAULT '{}'::jsonb,
  approved_by uuid REFERENCES users(id),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(domain, release_version)
);

CREATE OR REPLACE FUNCTION touch_replay_job_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS replay_jobs_touch_updated_at ON replay_jobs;
CREATE TRIGGER replay_jobs_touch_updated_at
BEFORE UPDATE ON replay_jobs
FOR EACH ROW EXECUTE FUNCTION touch_replay_job_updated_at();
