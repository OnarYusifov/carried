ALTER TABLE users
  ADD COLUMN IF NOT EXISTS handle text,
  ADD COLUMN IF NOT EXISTS password_hash text,
  ADD COLUMN IF NOT EXISTS last_login_at timestamptz;

UPDATE users
SET handle = 'member-' || left(replace(id::text, '-', ''), 8)
WHERE handle IS NULL;

ALTER TABLE users ALTER COLUMN handle SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_handle_lower_idx ON users(lower(handle));
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users(lower(email));

ALTER TABLE replay_contributors
  ADD COLUMN IF NOT EXISTS claimed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS claimed_at timestamptz;

CREATE TABLE IF NOT EXISTS account_auth_attempts (
  id bigserial PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('login', 'register')),
  email_hash text NOT NULL,
  network_hash text NOT NULL,
  successful boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS account_auth_attempts_network_idx
  ON account_auth_attempts(network_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS account_auth_attempts_email_idx
  ON account_auth_attempts(email_hash, created_at DESC);

CREATE TABLE IF NOT EXISTS replay_player_claims (
  upload_id uuid PRIMARY KEY REFERENCES replay_uploads(id) ON DELETE CASCADE,
  puuid text NOT NULL,
  game_name text,
  tag_line text,
  source text NOT NULL CHECK (source IN ('contributor', 'match-context', 'replay-verified', 'admin')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS replay_player_claims_puuid_idx
  ON replay_player_claims(puuid, created_at DESC);
