ALTER TABLE replay_player_claims
  ADD COLUMN IF NOT EXISTS region text;

ALTER TABLE replay_domain_releases
  DROP CONSTRAINT IF EXISTS replay_domain_releases_state_check;
ALTER TABLE replay_domain_releases
  ADD CONSTRAINT replay_domain_releases_state_check
  CHECK (state IN ('draft', 'beta', 'staging', 'approved', 'disabled'));

CREATE TABLE IF NOT EXISTS replay_review_annotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES replay_reports(id) ON DELETE CASCADE,
  evidence_id text,
  round_number integer,
  metric_id text,
  verdict text NOT NULL CHECK (verdict IN ('correct', 'incorrect', 'unclear')),
  note text,
  reviewer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS replay_review_annotations_report_idx
  ON replay_review_annotations(report_id, created_at DESC);

INSERT INTO replay_domain_releases(domain, release_version, state, automated_gate_report)
SELECT domain, '0.1.0', 'beta', '{"posture":"breadth-first","limitations_visible":true}'::jsonb
FROM unnest(ARRAY['match','combat','aim','movement','duels','round-impact','economy','abilities','spatial','coaching']) AS domain
ON CONFLICT (domain, release_version) DO NOTHING;
