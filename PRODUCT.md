# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The working-title beta serves individual VALORANT players who want to understand the decisions and mechanics inside each Competitive or Premier match, not only their aggregate rank history. Any visitor may contribute `.vrf` files; public contributor accounts track ownership, levels, and beta rewards, while reviewer and administrative tooling remains invite-only.

## Product Purpose

The product turns match history and replay telemetry into trustworthy, evidence-linked match analysis. The near-term goal is to calculate and validate every useful statistic at the individual-match level before compiling averages. The long-term goal is a coachless VALORANT product that can identify mistakes and explain how observable player actions affected the probability of winning a round and the match.

Success means players can find a match, see which factual domains are complete, inspect the evidence behind a value, and understand what the data cannot yet prove. Coaching conclusions and win-probability analysis only ship after the underlying match facts and validation matrix are complete.

## Positioning

The beta combines accessible player and match history already available through Henrik-derived data with first-party replay ingestion. Unlike products limited to summary APIs, the replay path is designed to preserve event-level evidence, opportunities, exclusions, coverage, parser provenance, and patch support for every reported value.

The feature ambition is informed by the breadth of CS2 analysis products such as Leetify and Scope.gg, translated to VALORANT mechanics and validated independently rather than copied as labels without compatible evidence.

## Operating Context

Existing permanent player profiles remain keyed by Riot PUUID. From a specific match, anyone may contribute any `.vrf`; that match and player PUUID are retained as pending context, not falsely presented as replay-verified identity. The public `/contribute` page accepts individual files and browser folders without asking users to classify them. Signed-in users retain account ownership and progress; anonymous contributors receive a private browser identity that is claimed automatically after registration or login. Uploads go directly to private S3-compatible storage. During point 1 the durable worker only streams, size-checks, hashes, and retains each compact source. Match-ID verification and all expanded parser output are deferred.

Reviewers inspect blocking cases, metric evidence, and domain coverage before approving a factual domain. New game patches are quarantined until compatibility is established. The current and previous patch are the supported processing window.

The application is deployed through Dokploy. Local development is for editing and verification only; production-like services are not hosted locally.

## Capabilities and Constraints

- PC Competitive and Premier replays are in scope, globally, with an English interface.
- Exact-match contribution, manual file selection, and browser folder import are supported. A desktop filesystem watcher is not planned for the first release.
- Every metric has an immutable definition version, eligibility rule, exclusions, dependencies, coverage, status, and evidence references.
- Factual domains release progressively. Failed or unavailable values are hidden with a specific reason while unaffected facts remain visible.
- Coaching verdicts and win probability added are intentionally gated. The beta does not publish heuristic verdicts.
- Match reports are public in the existing career flow. Contributor status is private to the contributor browser or signed-in account. Player identities from replay data appear only when explicitly opted in; everyone else is represented by a stable match-local anonymous label.
- Raw replays are retained for the long-term collection window (currently ten years unless deletion or storage policy requires a reviewed change). Derived reports are retained until account deletion; only data that is genuinely anonymous may remain afterward.
- The corpus may collect immediately for coverage and validation, but model training does not begin until full-match analysis is approved.
- The validation target is at least 500 invited-tester matches covering every map, agent, side, supported mode, and two supported patches, plus at least 50 manually reviewed samples for each released domain.
- Fresh uploads outrank reprocessing and backfills. Collection limits are high technical abuse guards, not a marketed product cap. No throughput claim is published before capacity is measured.
- The point-1 Dokploy worker handles two concurrent streaming checksum jobs and cannot invoke the parser. Capacity must be measured before increasing concurrency or making throughput claims.
- Henrik-derived fields remain the trusted source on disagreement until a developer reviews and releases the corresponding replay domain.
- Agent names shown to users must be Riot's real public agent names such as Jett and Chamber, never internal codenames.

## Brand Commitments

No final product name has been chosen. `carried.trayb.az`, repository identifiers, queue names, and legacy “carried / got carried” match labels are temporary implementation or feature vocabulary, not a commitment to a `carried.gg` brand. The visible shell uses the descriptive working label “VALORANT Reports beta” until naming is decided.

The existing dark application and current match-history experience remain the incumbent product world while replay analysis is introduced gradually.

## Evidence on Hand

- The current Henrik-backed profile and match experience is implemented in `app/page.tsx`, `app/match/[id]/page.tsx`, and `app/api`.
- The replay parser, normalization research, agent catalog, event analysis, and fixtures are under `replay-extractor/` and `VALORANT_REPLAY_INTEGRATION_RESEARCH.md`.
- The versioned metric registry is in `lib/replay/metric-registry.ts`; database lineage and review gates are defined under `db/migrations/` and `lib/replay/`.
- No approved coaching model, round win-probability model, testimonials, accuracy benchmark, or throughput benchmark exists yet. Future work must not fabricate these.

## Product Principles

1. Build the match truth before the average.
2. Make every value traceable to evidence, eligibility, exclusions, parser version, and patch.
3. Release domains independently; partial truth is useful when its boundaries are explicit.
4. Preserve privacy and identity separation while building a pooled validation corpus.
5. Prefer visible uncertainty and review queues over silent fallbacks or plausible-looking estimates.

## Accessibility & Inclusion

Core upload, status, report, evidence, and review workflows must be usable by keyboard, preserve visible focus, expose status changes in text, and not rely on color alone. Motion respects reduced-motion preferences. Anonymous participants must not be identifiable through names, account IDs, internal codenames, or raw metadata.
