# Carried replay workers

This directory contains two bounded workers. The intake application is built from [`Dockerfile`](Dockerfile); the compact analysis application is built from [`Dockerfile.analysis`](Dockerfile.analysis). Both run without a public domain and remain separate from `carried-web`.

The worker:

1. accepts a durable PostgreSQL/BullMQ job created by the main Carried application;
2. streams the private S3-compatible `input.vrf` object without expanding it;
3. verifies its actual size and computes its SHA-256 checksum;
4. records known match-page context, or leaves a bulk upload explicitly unassigned;
5. stores source provenance and a deferred-identity routing manifest;
6. expires stale multipart sessions and retained raw objects according to policy.

The intake worker does **not** run the parser or trust match-page context as identity. The analysis worker consumes every retained job, extracts the authoritative MatchID, routes exact and bulk uploads, joins character actors to replay subjects, compacts supported movement and gunplay exports into `analysis.json`, uploads that compact artifact, and deletes the temporary expansion. It labels the current stopped-shot calculation as a proxy and keeps world state, crosshair placement, economy, utility, complete rounds, WPA and coaching unavailable.

Deploy the analysis worker with the same database and S3 settings, using `Dockerfile.analysis`. It polls retained jobs and requires no Redis connection. The image pins the parser commit, applies the local manifest patch and builds the CLI as a self-contained .NET executable.

## Parser and agent catalog

The analysis image pins [`michel-giehl/ValorantReplayParser`](https://github.com/michel-giehl/ValorantReplayParser) and applies [`parser-patches/replay-metadata.patch`](parser-patches/replay-metadata.patch). The intake image deliberately excludes it, so collection cannot accidentally trigger multi-gigabyte exports.

Replay character paths may contain Riot developer codenames. [`agent-catalog.json`](agent-catalog.json) maps those internal identifiers to public agent names. Unknown identifiers stay hidden as `Unknown agent` rather than leaking a codename.

Refresh and verify the catalog after a new playable-agent release:

```bash
node scripts/update-agent-catalog.mjs
node --test test/agent-catalog.test.mjs
```

## Required runtime configuration

- PostgreSQL through `DATABASE_URL` or `PG*` variables
- `REDIS_URL`
- private S3-compatible bucket settings and credentials
- `REPLAY_ACTIVE_MILESTONE=1` for the intake worker only
- the same `REPLAY_PARSER_COMMIT`, queue name, upload limit, and retention values used by the web application

Analysis-only configuration:

- `REPLAY_ANALYSIS_MODE` (`paused`, `canary`, or `active`; defaults to `paused`)
- `REPLAY_ANALYSIS_CANARY_JOB_IDS` (comma-separated UUIDs required in canary mode)
- `REPLAY_PARSER_EXECUTABLE` (defaults to the binary included in `Dockerfile.analysis`)
- `REPLAY_ANALYSIS_POLL_MS` (defaults to 5000)
- `REPLAY_ANALYSIS_LEASE_MINUTES` (defaults to 30)
- `REPLAY_ANALYSIS_MAX_ATTEMPTS` (defaults to 2)
- `REPLAY_STOPPED_VELOCITY_THRESHOLD` (temporary proxy threshold; defaults to 30 and remains visibly labeled as a proxy)
- `TMPDIR` (worker-only scratch volume; never shared with the web service)

Shared connection values come from the Carried project's Dokploy environment variables. Secrets belong in Dokploy and must never be committed as resource exports.
