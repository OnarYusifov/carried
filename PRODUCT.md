# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Carried serves individual VALORANT players who want to understand the decisions and mechanics inside each Competitive or Premier match, not only their aggregate rank history. Any visitor may contribute `.vrf` files; public contributor accounts track ownership, levels, and beta rewards, while reviewer and administrative tooling remains invite-only.

## Product Purpose

Carried turns match history and replay telemetry into trustworthy, evidence-linked match analysis. The near-term goal is to calculate and validate every useful statistic at the individual-match level before compiling averages. The long-term goal is an independent improvement product that can identify mistakes and explain how observable player actions affected the probability of winning a round and the match.

Success means players can find a match, see which factual domains are complete, inspect the evidence behind a value, and understand what the data cannot yet prove. Coaching conclusions and win-probability analysis only ship after the underlying match facts and validation matrix are complete.

## Positioning

The beta combines accessible player and match history already available through Henrik-derived data with first-party replay ingestion. Unlike products limited to summary APIs, the replay path is designed to preserve event-level evidence, opportunities, exclusions, coverage, parser provenance, and patch support for every reported value.

The feature ambition is informed by the breadth of CS2 analysis products such as Leetify and Scope.gg, translated to VALORANT mechanics and validated independently rather than copied as labels without compatible evidence.

## Operating Context

Existing permanent player profiles remain keyed by Riot PUUID. A replay contribution never asks the uploader which Riot account played: the standard `.vrf` filename supplies an untrusted MatchID hint, the analysis worker extracts the authoritative replay MatchID, and Henrik supplies the complete roster of player PUUIDs for that match. A renamed file is routed by parser evidence rather than its filename. The public `/contribute` page accepts individual files and browser folders without asking users to classify them. Signed-in users retain account ownership and progress; anonymous contributors receive a private browser identity that is claimed automatically after registration or login. Uploads go directly to private S3-compatible storage. Intake streams, size-checks, hashes, and retains each source; analysis performs authoritative routing and publishes only released compact metrics.

Reviewers inspect blocking cases, metric evidence, and domain coverage before approving a factual domain. New game patches are quarantined until compatibility is established. The current and previous patch are the supported processing window.

The application is deployed through Dokploy. Local development is for editing and verification only; production-like services are not hosted locally.

Commodity infrastructure and product plumbing use mature maintained components before custom code is considered: Dokploy database/templates for standard services, Better Auth for authentication, BullMQ for durable queueing, S3-compatible object storage for replay transfer, and Recharts for the planned radar view. Custom implementations are reserved for Carried-specific Henrik normalization, replay parsing, evidence contracts, and metrics, or for a documented requirement that available production-proven components cannot meet.

PostgreSQL is the durable system of record for Henrik match payloads, the player registry, RR history, computed profile snapshots, accounts, and replay provenance. Redis is a hot cache and queue, not the only copy of product data. Existing Redis career keys are imported non-destructively, and the old cache remains available until import counts are reviewed.

## Capabilities and Constraints

- The incumbent match overview is protected product behavior: it first shows the selected player's four core game statistics—ACS, K/D, damage delta per round, and KAST—and the existing carried / got carried / costed / neutral verdict. The profile layout and its carried / neutral / costed summary counts also remain unchanged. Infrastructure, authentication, replay intake, detailed metric domains, and the planned radar view must not redesign, replace, hide, or reorder that experience without explicit approval.
- PC Competitive and Premier replays are in scope, globally, with an English interface.
- Exact-match contribution, manual file selection, and browser folder import are supported. A desktop filesystem watcher is not planned for the first release.
- Every metric has an immutable definition version, eligibility rule, exclusions, dependencies, coverage, status, and evidence references.
- Factual domains release progressively. Failed or unavailable values are hidden with a specific reason while unaffected facts remain visible.
- Coaching verdicts and win probability added are intentionally gated. The beta does not publish heuristic verdicts.
- Match reports are public in the existing career flow. Contributor status is private to the contributor browser or signed-in account. Replay subjects may be attached to public player statistics only when both MatchID and PUUID reconcile against that match's public Henrik roster; unresolved parser identifiers remain private and appear only as stable match-local anonymous labels.
- Raw replays are retained for the long-term collection window (currently ten years unless deletion or storage policy requires a reviewed change). Derived reports are retained until account deletion; only data that is genuinely anonymous may remain afterward.
- The corpus may collect immediately for coverage and validation, but model training does not begin until full-match analysis is approved.
- The validation target is at least 500 invited-tester matches covering every map, agent, side, supported mode, and two supported patches, plus at least 50 manually reviewed samples for each released domain.
- Fresh uploads outrank reprocessing and backfills. Collection limits are high technical abuse guards, not a marketed product cap. No throughput claim is published before capacity is measured.
- The intake worker handles two concurrent streaming checksum jobs and cannot invoke the parser. The separate analysis worker parses one replay at a time with explicit pause/canary/active controls. Capacity must be measured before increasing concurrency or making throughput claims.
- Henrik-derived fields remain the trusted source on disagreement until a developer reviews and releases the corresponding replay domain.
- Agent names shown to users must be Riot's real public agent names such as Jett and Chamber, never internal codenames.

## Planned match spider graphs — specification only, not implemented

Every match will eventually include spider/radar views that summarize the selected player's complete eligible metric set for that game. This is recorded as a plan only: no graph, score, normalization, or new metric is implemented in the current milestone.

The eventual UI will use the already-installed Recharts radar components and the existing design system rather than a hand-built chart renderer. This is still specification only; no chart component is mounted or calculated now.

The overview radar will use stable, readable dimensions: **Firepower**, Aim, Movement, Openings & Duels, Trading & Teamplay, Utility, Economy, Objective Play, Survival & Clutch, and Positioning & Map Control. Each dimension will open a second radar or metric ledger containing every eligible underlying value available for that match; the overview must not hide the inputs behind a single unexplained score.

- Henrik is the always-available baseline. The implementation first inventories every raw Henrik field and adds every deterministic match-level derivation that survives definition review, including combat output, ACS, K/D/A, per-round rates, damage and damage delta, KAST inputs, multikills, opening events, plants/defuses, economy/loadout facts, ability casts, round participation, score, side, map, agent, and rank context wherever the payload actually contains the required evidence.
- Replays add detail that Henrik cannot prove, such as shot accuracy and error, time-to-damage, crosshair placement, movement and pathing, trade opportunities, spacing, utility timing and affected targets, exact economy timing, positioning/map control, clutch decisions, and event-level evidence.
- Missing, ineligible, or unsupported values are shown as unavailable and are excluded from normalization; they are never converted to zero. Every axis exposes source (`Henrik`, `replay`, or both), coverage, eligibility, definition version, patch support, and evidence links.
- Scores are normalized only against an approved comparison cohort appropriate to patch, rank, map, side, agent/role, and sample size. Raw values remain visible. A change to an axis definition creates a new immutable version rather than rewriting historical meaning.
- The graph ships only after the underlying metric registry, PostgreSQL history, Redis import, replay coverage, and validation samples are complete. Until then Henrik match facts remain the product and replay-only axes stay gated.

## Brand Commitments

The product name is **Carried**. Public navigation, metadata, account surfaces, contribution flows, and reports use that name consistently. The “carried / got carried / costed / neutral” vocabulary is a distinctive match verdict inside Carried, but the verdict remains secondary to the evidence and improvement guidance around it. Repository identifiers, queue names, and the current `carried.trayb.az` hostname are implementation details rather than brand guidance.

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
6. Adopt proven maintained components for standard concerns; write custom code only where Carried's domain requirements are genuinely specific.

## Accessibility & Inclusion

Core upload, status, report, evidence, and review workflows must be usable by keyboard, preserve visible focus, expose status changes in text, and not rely on color alone. Motion respects reduced-motion preferences. Anonymous participants must not be identifiable through names, account IDs, internal codenames, or raw metadata.
