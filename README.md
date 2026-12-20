# Carried

[![CI](https://github.com/OnarYusifov/carried/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/OnarYusifov/carried/actions/workflows/ci.yml)

Carried is a match analysis site for VALORANT. You search a Riot ID, and it reviews the current Act one match at a time: how you played, whether you carried or got carried, and how much rank rating you left on the table.

**Live beta: [carried.trayb.az](https://carried.trayb.az)**

![A Carried profile page with the verdict summary, the RR history chart and the match list](docs/screenshots/profile.png)

I built Carried alone. It is in active development, and friends and public players already use the beta.

## What it does

- **Match verdicts.** Each match gets one label that compares you with your team.

  | | Your team won | Your team lost |
  |---|---|---|
  | **You played above your team** | Carried | Dragged |
  | **You played below your team** | Got carried | Costed |

  A match where you were level with your team is Neutral, and draws are counted on their own.
- **Match grades.** Each match gets a grade from S to F, from ACS, K/D, damage delta per round and KAST, measured against competitive baselines.
- **Rank view.** The profile shows the RR history as a chart, an estimate of the RR that the costed games lost, and the rank that this RR would give.
- **Match reports.** Each match in the career list opens a report with the statistics first.
- **Stream overlay.** A page builds a browser source link for OBS that shows the live rank and RR. The streamer brings their own HenrikDev API key, and Carried does not store it.
- **Replay contribution.** Players can upload `.vrf` replay files. A worker validates each file, and a second worker reads it with a replay parser to add shot data that the match API does not have. This part is at an early stage, and most replay metrics are still gated.

| Search | Stream overlay |
|---|---|
| ![The Carried home page with the Riot ID search](docs/screenshots/home.png) | ![The overlay generator with the OBS preview](docs/screenshots/overlay.png) |

## How it is built

| Part | Technology |
|---|---|
| Web app | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4 |
| Charts | Recharts |
| Accounts | Better Auth, with sessions in PostgreSQL |
| Database | PostgreSQL, with ordered SQL migrations in `db/migrations` |
| Cache and queue | Redis and BullMQ |
| Replay storage | S3-compatible object storage, with direct multipart uploads from the browser |
| Replay workers | Node.js workers in `replay-extractor`, plus a pinned .NET replay parser |
| Hosting | Docker images on a VPS with Dokploy |

Some parts that I would point a reviewer to:

- **Rate-limited data source.** All match data comes from the [HenrikDev API](https://github.com/Henrik-3/unofficial-valorant-api). `lib/valorant.ts` sends the requests one at a time, reads the quota headers, and pauses a scan when the quota is near its limit.
- **Durable scan jobs.** A scan is a server-side job for one player (`lib/analysis-queue.ts`). The job survives a restart, and a second request for the same player joins the job that already runs.
- **A system of record.** PostgreSQL holds the match payloads, the player registry, the RR history and the computed profiles. Redis is only a cache and a queue.
- **Replay intake.** An upload goes directly from the browser to private object storage. The intake worker checks the size and the SHA-256 hash. The analysis worker gets the match ID from the replay itself and does not trust the file name.
- **Versioned metrics.** Each replay metric has a definition with a version, an eligibility rule and a status (`lib/replay/metric-registry.ts`). A metric appears only after its domain is released.

## Repository layout

| Path | Content |
|---|---|
| `app/` | The pages and the API routes |
| `components/` | The React components |
| `lib/` | The HenrikDev client, the scoring, the queue, the auth and the replay logic |
| `db/migrations/` | The SQL migrations |
| `replay-extractor/` | The replay intake worker and the replay analysis worker |
| `career-backfill/` | A one-time job that imports the old Redis data into PostgreSQL |
| `scripts/` | The migration runner and the backfill script |

## Checks

```bash
npm ci
npm run test:replay
npx tsc --noEmit
npm run build
```

GitHub Actions runs the same four commands on every pull request and every push to `main`.

The variables that the app needs are in [`.env.example`](.env.example). You need your own HenrikDev API key to run a scan.

## More documents

- [PRODUCT.md](PRODUCT.md): the product goals, the privacy rules and the principles.
- [DESIGN.md](DESIGN.md): the design system.
- [DEPLOY.md](DEPLOY.md): the deployment and operations notes.
- [VALORANT_REPLAY_INTEGRATION_RESEARCH.md](VALORANT_REPLAY_INTEGRATION_RESEARCH.md): the research for the replay analysis.
- [replay-extractor/README.md](replay-extractor/README.md): the replay workers.

## Status

Carried is a beta. The match verdicts, the grades, the rank view and the overlay work today. Replay analysis releases one metric domain at a time. Coaching advice and win probability are planned, and they are not in the product yet.

## Licence

The code is under the [MIT licence](LICENSE).

The licence does not cover the VALORANT names, images and other game content. The replay analysis image builds the third-party [ValorantReplayParser](https://github.com/michel-giehl/ValorantReplayParser), which has its own licence.

Carried isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
