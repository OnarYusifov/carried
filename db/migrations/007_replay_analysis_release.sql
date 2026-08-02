INSERT INTO replay_metric_definitions(
  metric_id, definition_version, registry_version, domain, unit,
  release_gate, aggregation, definition
) VALUES
  (
    'combat.shots', '1.0.0', 'carried.metrics.v1', 'combat', 'count',
    'facts', 'sum',
    '{"id":"combat.shots","version":"1.0.0","registryVersion":"carried.metrics.v1","domain":"combat","unit":"count","releaseGate":"facts","aggregation":"sum","definition":"Eligible firearm shots emitted by the supported replay parser."}'::jsonb
  ),
  (
    'movement.stopped_first_shot_rate', '1.0.0', 'carried.metrics.v1', 'movement', 'percent',
    'facts', 'weighted-ratio',
    '{"id":"movement.stopped_first_shot_rate","version":"1.0.0","registryVersion":"carried.metrics.v1","domain":"movement","unit":"percent","releaseGate":"facts","aggregation":"weighted-ratio","definition":"Replay shots at or below the beta velocity threshold divided by shots with an eligible movement sample."}'::jsonb
  )
ON CONFLICT(metric_id, definition_version) DO UPDATE SET
  registry_version = EXCLUDED.registry_version,
  domain = EXCLUDED.domain,
  unit = EXCLUDED.unit,
  release_gate = EXCLUDED.release_gate,
  aggregation = EXCLUDED.aggregation,
  definition = EXCLUDED.definition,
  active = true;

UPDATE replay_domain_releases
SET state = CASE WHEN domain IN ('combat', 'movement') THEN 'beta' ELSE 'draft' END,
    automated_gate_report = CASE
      WHEN domain IN ('combat', 'movement')
      THEN '{"posture":"compact-beta","parserBacked":true,"limitationsVisible":true}'::jsonb
      ELSE '{"posture":"not-released","parserBacked":false}'::jsonb
    END
WHERE release_version = '0.1.0';

CREATE INDEX IF NOT EXISTS replay_jobs_analysis_lease_idx
  ON replay_jobs(state, lease_expires_at, priority, created_at)
  WHERE state IN ('ingested','parsing','normalizing','analyzing','reconciling');
