# Carried replay intake worker

This directory contains only the executable worker for development point 1: durable replay intake and routing. In Dokploy it is a separate **Application** named `carried-replay-worker`, built from this directory's existing [`Dockerfile`](Dockerfile). It has no public domain and is not nested into, or deployed as a replacement for, `carried-web`.

The worker:

1. accepts a durable PostgreSQL/BullMQ job created by the main Carried application;
2. streams the private S3-compatible `input.vrf` object without expanding it;
3. verifies its actual size and computes its SHA-256 checksum;
4. records known match-page context, or leaves a bulk upload explicitly unassigned;
5. stores source provenance and a deferred-identity routing manifest;
6. expires stale multipart sessions and retained raw objects according to policy.

It does **not** run the replay parser, expand a replay, publish gameplay facts, calculate averages, estimate WPA, or generate coaching. Those remain gated by [`FEATURE_ROADMAP.md`](FEATURE_ROADMAP.md), and changing `REPLAY_ACTIVE_MILESTONE` away from `1` makes this worker refuse to start.

## Deferred parser and agent catalog

The future extraction image will pin [`michel-giehl/ValorantReplayParser`](https://github.com/michel-giehl/ValorantReplayParser) and apply [`parser-patches/replay-metadata.patch`](parser-patches/replay-metadata.patch). The milestone-1 intake image deliberately excludes that parser so collection cannot accidentally trigger multi-gigabyte exports.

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
- `REPLAY_ACTIVE_MILESTONE=1`
- the same `REPLAY_PARSER_COMMIT`, queue name, upload limit, and retention values used by the web application

Shared connection values come from the Carried project's Dokploy environment variables. Secrets belong in Dokploy and must never be committed as resource exports.
