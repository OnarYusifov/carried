# Carried replay intake worker

This directory contains only the executable worker for development point 1: durable replay intake and routing. It is deployed through the root [`compose.dokploy.yml`](../compose.dokploy.yml); there is no local web server or local hosting workflow.

The worker:

1. accepts a durable PostgreSQL/BullMQ job created by the main Carried application;
2. downloads the private S3-compatible `input.vrf` object into isolated scratch space;
3. verifies its actual size and computes its SHA-256 checksum;
4. runs the pinned parser only far enough to read replay provenance and the authoritative Match ID;
5. marks an exact-match contribution as `matched`, a mismatch as `redirected`, a bulk contribution as `organized`, or an unresolved file as `unassigned`;
6. stores the routing manifest and source-artifact provenance, then removes all temporary parser output;
7. expires stale multipart sessions and retained raw objects according to policy.

It does **not** publish replay-derived gameplay facts, metric calculations, averages, WPA, or coaching. Those remain gated by [`FEATURE_ROADMAP.md`](FEATURE_ROADMAP.md), and changing `REPLAY_ACTIVE_MILESTONE` away from `1` makes this worker refuse to start.

## Parser and agent catalog

The image builds and pins [`michel-giehl/ValorantReplayParser`](https://github.com/michel-giehl/ValorantReplayParser) at commit `7106d5acba980c5bdc94a193918f605e43b3c687`. [`parser-patches/replay-metadata.patch`](parser-patches/replay-metadata.patch) adds the manifest metadata needed for provenance and routing.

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

The root Dokploy Compose file sets the non-secret defaults. Secrets belong in Dokploy and must never be committed as resource exports.
