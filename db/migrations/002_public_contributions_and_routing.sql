CREATE TABLE IF NOT EXISTS replay_contributors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  network_hash text NOT NULL,
  blocked_at timestamptz,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS replay_contributors_network_created_idx
  ON replay_contributors(network_hash, created_at DESC);

ALTER TABLE replay_batches
  ALTER COLUMN user_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS contributor_id uuid REFERENCES replay_contributors(id) ON DELETE CASCADE;
ALTER TABLE replay_batches DROP CONSTRAINT IF EXISTS replay_batches_principal_check;
ALTER TABLE replay_batches ADD CONSTRAINT replay_batches_principal_check
  CHECK (num_nonnulls(user_id, contributor_id) = 1);
CREATE INDEX IF NOT EXISTS replay_batches_contributor_created_idx
  ON replay_batches(contributor_id, created_at DESC) WHERE contributor_id IS NOT NULL;

ALTER TABLE replay_uploads
  ALTER COLUMN user_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS contributor_id uuid REFERENCES replay_contributors(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS expected_match_id uuid,
  ADD COLUMN IF NOT EXISTS contribution_source text NOT NULL DEFAULT 'bulk';
ALTER TABLE replay_uploads DROP CONSTRAINT IF EXISTS replay_uploads_principal_check;
ALTER TABLE replay_uploads ADD CONSTRAINT replay_uploads_principal_check
  CHECK (num_nonnulls(user_id, contributor_id) = 1);
ALTER TABLE replay_uploads DROP CONSTRAINT IF EXISTS replay_uploads_contribution_source_check;
ALTER TABLE replay_uploads ADD CONSTRAINT replay_uploads_contribution_source_check
  CHECK (contribution_source IN ('exact-match', 'bulk'));
CREATE INDEX IF NOT EXISTS replay_uploads_contributor_created_idx
  ON replay_uploads(contributor_id, created_at DESC) WHERE contributor_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS replay_uploads_expected_match_idx
  ON replay_uploads(expected_match_id) WHERE expected_match_id IS NOT NULL;

ALTER TABLE replay_jobs
  ALTER COLUMN user_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS contributor_id uuid REFERENCES replay_contributors(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS expected_match_id uuid,
  ADD COLUMN IF NOT EXISTS routing_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS routing_manifest jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE replay_jobs DROP CONSTRAINT IF EXISTS replay_jobs_principal_check;
ALTER TABLE replay_jobs ADD CONSTRAINT replay_jobs_principal_check
  CHECK (num_nonnulls(user_id, contributor_id) = 1);
ALTER TABLE replay_jobs DROP CONSTRAINT IF EXISTS replay_jobs_routing_status_check;
ALTER TABLE replay_jobs ADD CONSTRAINT replay_jobs_routing_status_check
  CHECK (routing_status IN ('pending', 'matched', 'redirected', 'organized', 'unassigned'));
CREATE INDEX IF NOT EXISTS replay_jobs_contributor_created_idx
  ON replay_jobs(contributor_id, created_at DESC) WHERE contributor_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS replay_jobs_expected_match_idx
  ON replay_jobs(expected_match_id) WHERE expected_match_id IS NOT NULL;
