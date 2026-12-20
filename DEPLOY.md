# Carried: deployment and operations

These are the notes for running Carried in production. For an overview of the project, see [README.md](README.md).

Carried is a VALORANT match-analysis application. The `main` branch is canonical: Riot IDs resolve to permanent PUUID profiles, server-owned analysis jobs survive closed tabs and restarts, PostgreSQL durably preserves match history and RR records, and Redis accelerates hot reads and queues. Henrik-backed facts remain the trusted product source. Replay analysis is released incrementally behind database-backed domain gates.

## Canonical beta flow

1. `/` resolves `Name#Tag` and region through `/api/resolve`.
2. The player lands on `/profile/[puuid]`, which reads the permanent profile snapshot and player registry.
3. `/api/analyze` creates or reuses a durable, per-PUUID analysis job; `/api/analyze/[id]` is polled while the serialized Henrik worker runs.
4. Current-Act matches are normalized and scored with ACS, K/D, damage delta per round, and KAST. Raw Henrik payloads, player records, profile snapshots, and the permanent match-to-RR ledger are written to PostgreSQL; Redis remains a hot copy.
5. Selecting a career-history match opens `/match/[id]`, a stats-first report. Replay upload is a secondary source action inside that report.
6. `/contribute` accepts public replay contributions. Intake retains each file; the separate analysis worker extracts its authoritative MatchID, validates replay subjects against Henrik's roster, and publishes only released beta metrics.

## Active release: replay intake plus compact analysis

The production-safe foundation currently provides:

- public anonymous or signed-in replay contribution, with invite-only reviewer administration;
- direct multipart uploads to private S3-compatible storage;
- durable PostgreSQL upload, batch, job, artifact, and provenance records;
- a Redis/BullMQ worker queue with database-backed recovery;
- authoritative source size and SHA-256 validation;
- an `ingested` state that means “retained and transport-validated”; only `ready` means a compact report was persisted;
- stale multipart cleanup and the currently approved ten-year raw-object retention window;
- explicit failed, unsupported, and quarantine states for future processing;
- Better Auth sessions and credential accounts backed by PostgreSQL;
- separate Dokploy services: the existing web application, managed PostgreSQL and Redis, template-based S3-compatible storage, and one resource-bounded replay worker.

The compact analysis release publishes parser-backed shot count and a visibly labeled stopped-shot velocity proxy. Unsupported metrics, aggregate statistics, WPA, and coaching remain unavailable. `REPLAY_ACTIVE_MILESTONE=1` continues to lock the intake worker; the separate analysis worker is controlled by `REPLAY_ANALYSIS_MODE`.

## Verification without local hosting

Local work is limited to editing, static checks, unit tests, and image builds. Do not run the application or its production services locally.

```bash
npm run test:replay
npx tsc --noEmit
npm run build
```

These checks do not start containers. Database migrations and end-to-end S3/queue checks must run in an isolated Dokploy staging environment.

## Dokploy deployment

Keep the existing Dokploy **Application** named `carried-web`. It is the only website service and remains the owner of `carried.trayb.az`; do not create a Compose copy of the web application. Standard infrastructure uses Dokploy's maintained Database services or template catalog, while only Carried-specific executables use this repository's Dockerfiles.

The production services are:

| Dokploy service | Kind | Public domain | Responsibility |
| --- | --- | --- | --- |
| `carried-web` | Existing Application | `carried.trayb.az` → port 3000 | Next.js, Better Auth, Henrik reads, upload orchestration |
| `carried-cache` | Existing Redis Database | None | Hot cache and BullMQ; reuse it rather than creating another Redis |
| `carried-postgres` | Native PostgreSQL Database service | None | Durable career, auth, replay, and provenance data |
| `carried-replay-storage` | Official Dokploy MinIO template | Template-generated HTTPS hostname → S3 API port 9000 | Private replay objects and signed multipart upload transport |
| `carried-replay-worker` | Application built from `replay-extractor/Dockerfile` | None | Dedicated replay parser/worker boundary; it remains intake-only until parser milestone approval |
| `carried-replay-analysis` | Application built from `replay-extractor/Dockerfile.analysis` | None | Sequential pinned parser, authoritative routing, compact metrics, and private `analysis.json` publication |

All six belong to the existing Carried project and `production` environment. Put shared connection values at project/environment scope and reference them from the exact services that consume them. The web and workers exchange durable state through PostgreSQL, Redis, and the private S3 bucket; they do not need a shared writable application filesystem. The MinIO template owns its persistent named volume. The analysis worker alone owns a temporary scratch volume through `TMPDIR`.

Dokploy must provide these secrets/environment values to `carried-web`:

- `APP_ORIGIN`
- `BETTER_AUTH_SECRET` (at least 32 random characters)
- `DATABASE_URL` (reference the managed `carried-postgres` internal URL)
- `REDIS_URL` (reference the existing managed `carried-cache` internal URL)
- `ADMIN_INVITE_TOKEN`
- `CONTRIBUTOR_HASH_SECRET` and `AUTH_RATE_LIMIT_SECRET`
- `RESEND_API_KEY` and `RESEND_FROM`
- `REPLAY_S3_ACCESS_KEY_ID`, `REPLAY_S3_SECRET_ACCESS_KEY`, and `REPLAY_S3_BUCKET`
- `REPLAY_S3_PUBLIC_ENDPOINT` (the template's HTTPS S3 API hostname, or a reviewed custom S3 hostname)
- `HENRIK_API_KEY` (keep the value already present on `carried-web`)
- `CAREER_REDIS_URL` while the legacy Redis cache is being imported

The worker receives the same `DATABASE_URL`, `REDIS_URL`, queue name, S3 credentials/endpoints, upload limit, retention, and `REPLAY_ACTIVE_MILESTONE=1`; it does not receive the Henrik key, auth secret, email credentials, or a public domain.

The S3 bucket stays private, permits multipart CORS uploads from `APP_ORIGIN`, and denies public reads. The public storage hostname exposes only MinIO's S3 API so browsers can use short-lived signed upload URLs; the MinIO console remains disabled. The worker enforces raw expiry from the database. A provider lifecycle rule that aborts incomplete multipart uploads after one day and applies the reviewed `raw/` retention policy should also be configured as defense in depth.

In the original `carried-web` Domains tab, restore `carried.trayb.az`, path `/`, container port `3000`, and HTTPS. Do not attach that hostname to another Application or Compose stack. Import MinIO from Dokploy's template catalog instead of writing a storage Compose file from scratch. Keep only the template's HTTPS S3 API domain on `minio` port `9000`; never expose its console. A custom `replays.carried.trayb.az` host may replace the generated hostname after its DNS record exists.

The older standalone replay-extractor quick tunnel is an experimental prototype, not a production service boundary. Preserve its data volume until it has been audited, but do not expose or reuse the unauthenticated tunnel API; deploy the repository's worker as an internal Dokploy Application instead.

The current template deployment uses its generated HTTPS S3 API URL for both `REPLAY_S3_ENDPOINT` and `REPLAY_S3_PUBLIC_ENDPOINT`. If a later storage provider exposes a private service endpoint, only `REPLAY_S3_ENDPOINT` changes; `REPLAY_S3_PUBLIC_ENDPOINT` must always be a browser-resolvable HTTPS hostname. Switching to AWS S3, R2, or another compatible provider therefore changes environment values, not application code.

Dokploy's global **S3 Destinations** feature is used for database and named-volume backups. It does not automatically become application object storage, so replay uploads retain their explicit S3-compatible endpoint and credentials. The same external bucket can be configured deliberately for either responsibility with separate credentials and prefixes.

## Authentication

Better Auth owns credential hashing, session creation and rotation, cookie security, origin checks, shared PostgreSQL rate limiting, and invitation magic-link verification. The root layout reads the session on the server and seeds the client auth state, so navigation never renders a speculative logged-out header before discovering the session. Migration `005_better_auth.sql` preserves existing password accounts through a legacy hash verifier. Existing hand-rolled sessions cannot be converted from their one-way token hashes, so every already-signed-in user logs in once after the migration.

## Henrik and legacy Redis migration

Henrik remains the baseline source for every match and every statistic that can be deterministically derived from its payload. Replay-derived event detail enriches that baseline later; missing replay coverage never removes or replaces Henrik facts.

Migration `004_career_henrik_data.sql` creates durable career tables. Runtime reads prefer PostgreSQL, fall back to the legacy Redis cache when necessary, backfill a Redis hit into PostgreSQL, and dual-write new Henrik results to PostgreSQL plus Redis. The one-shot Carried-specific backfill image imports legacy keys `m:*`, `mmr:*`, `players`, and `profile:*` from `CAREER_REDIS_URL`. It is idempotent, records its run and counts, and never deletes or mutates the source Redis data. Keep a backup and the existing `carried-cache` service until the completed import counts have been reviewed.

## Migration and release gate

The existing web image applies ordered SQL from [`db/migrations`](db/migrations) before Next.js starts. A PostgreSQL advisory lock serializes concurrent releases. Run the Redis backfill separately after migrations so a large legacy cache does not create web deployment downtime.

Keep `REPLAY_ACTIVE_MILESTONE=1` on intake. Roll analysis from `paused` to `canary` and then `active`; release only metric domains whose database gate is `beta` or `approved`.

## Product record

Durable product decisions, privacy rules, retention, target users, and evidence boundaries are recorded in [`PRODUCT.md`](PRODUCT.md).
