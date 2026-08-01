# Carried

Carried is a VALORANT match-analysis application. The `beta` branch is canonical: Riot IDs resolve to permanent PUUID profiles, server-owned analysis jobs survive closed tabs and restarts, and Redis preserves match history and RR records. Henrik-backed facts remain the trusted product source. Replay development follows the six sequential milestones in [`replay-extractor/FEATURE_ROADMAP.md`](replay-extractor/FEATURE_ROADMAP.md); only milestone 1 is active.

## Canonical beta flow

1. `/` resolves `Name#Tag` and region through `/api/resolve`.
2. The player lands on `/profile/[puuid]`, which reads the permanent profile snapshot and player registry.
3. `/api/analyze` creates or reuses a durable, per-PUUID analysis job; `/api/analyze/[id]` is polled while the serialized Henrik worker runs.
4. Current-Act matches are normalized and scored with ACS, K/D, damage delta per round, and KAST. Raw match JSON is cached separately from the permanent match-to-RR ledger.
5. Selecting a career-history match opens `/match/[id]`, a stats-first report. Replay upload is a secondary source action inside that report.
6. `/contribute` accepts public replay contributions. The worker verifies, retains, and routes each file by its actual Match ID without publishing replay-derived gameplay facts in milestone 1.

## Active milestone: replay intake foundation

Milestone 1 creates space for later replay facts without claiming to have extracted or analyzed them. It currently provides:

- public anonymous or signed-in replay contribution, with invite-only reviewer administration;
- direct multipart uploads to private S3-compatible storage;
- durable PostgreSQL upload, batch, job, artifact, and provenance records;
- a Redis/BullMQ worker queue with database-backed recovery;
- authoritative source size and SHA-256 validation;
- a terminal `ingested` state that means “retained, transport-validated, and routed by replay Match ID,” not “gameplay facts approved”;
- stale multipart cleanup and one-year raw-object expiry;
- explicit failed, unsupported, and quarantine states for future processing;
- a Dokploy Compose topology for the web process, migration job, PostgreSQL, Redis, and one resource-bounded replay worker.

Parser-derived gameplay facts, metric organization, calculation validation, aggregate statistics, WPA, and coaching are not released in this milestone. The worker may read the replay header needed to determine the authoritative Match ID, then it stops. Later database tables and code may exist as inactive scaffolding, but the deployed worker is locked by `REPLAY_ACTIVE_MILESTONE=1`.

## Verification without local hosting

Local work is limited to editing, static checks, unit tests, and image builds. Do not run the application or its production services locally.

```bash
npm run test:replay
npx tsc --noEmit
docker compose -f compose.dokploy.yml config --quiet
npm run build
```

These checks do not start containers. Database migrations and end-to-end S3/queue checks must run in an isolated Dokploy staging environment.

## Dokploy deployment

[`compose.dokploy.yml`](compose.dokploy.yml) is the deployment source. Dokploy must provide these secrets/environment values:

- `APP_ORIGIN`
- `POSTGRES_PASSWORD`
- `REDIS_PASSWORD`
- `ADMIN_INVITE_TOKEN`
- `RESEND_API_KEY` and `RESEND_FROM`
- `REPLAY_S3_BUCKET`, region/endpoint/path-style settings, and private access credentials
- `HENRIK_API_KEY`

Passwords are passed through PostgreSQL `PG*` variables rather than interpolated into a URL, so generated secrets may safely contain URL-reserved characters.

The S3 bucket must be private, permit multipart CORS uploads from `APP_ORIGIN`, and deny public reads. The worker enforces raw expiry from the database. A provider lifecycle rule that aborts incomplete multipart uploads after one day and deletes the `raw/` prefix after 365 days should also be configured as defense in depth.

Dokploy routing should expose only the `web` service on port 3000. PostgreSQL, Redis, and the replay worker stay on the internal Compose network. Deployment and routing changes are made through Dokploy—not by starting a local server.

## Migration and release gate

The one-shot `migrate` service applies ordered SQL from [`db/migrations`](db/migrations). The `web` and `replay-worker` services wait for it to succeed.

Do not change `REPLAY_ACTIVE_MILESTONE` or enable parser-derived output until milestone 1 has been reviewed and the user explicitly approves milestone 2.

## Product record

Durable product decisions, privacy rules, retention, target users, and evidence boundaries are recorded in [`PRODUCT.md`](PRODUCT.md).
