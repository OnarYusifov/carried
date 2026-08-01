# Carried — VALORANT `.vrf` Replay Integration Research

**Research date:** 2026-07-31
**Carried repository:** <https://github.com/OnarYusifov/carried>
**Canonical Carried branch inspected:** `beta`
**Canonical beta commit inspected:** `c2c928030323587fb4a64c8402b5613bbd0297bd`
**Primary parser:** <https://github.com/michel-giehl/ValorantReplayParser>
**Parser commit inspected:** `7106d5acba980c5bdc94a193918f605e43b3c687`
**Parser commit date:** 2026-07-29
**Parser commit subject:** `feat: Add 13.02 transform`

## Executive conclusion

Carried should run replay parsing as a **separate .NET worker that consumes background jobs** and emits a **versioned, Carried-owned normalized replay document**.

The initial worker can invoke the maintained parser's published CLI as a subprocess. That is an implementation detail inside the worker, not something the Next.js request process should do directly. Later, the worker can reference the parser's .NET projects directly without changing the contract consumed by Carried.

Do not:

- Replace beta's existing four-metric match classification during the first replay integration.
- Parse `.vrf` files inside a long-lived Next.js HTTP/SSE request.
- Expose parser-native C# class names or raw NDJSON as Carried's application contract.
- Treat missing replay values as zero.
- Treat unsupported replay patches as corrupt uploads.

The replay parser supplies useful replicated facts, but it does **not** directly calculate visibility, positioning quality, engagement quality, utility quality, or decision-making. Those belong in a separate analytics layer built on top of normalized movement, combat, ability, round, and Spike timelines.

## 1. Existing Carried repository

### 1.1 Application shape

Carried beta is a Next.js 16 application whose public player records are permanently keyed by Riot PUUID. The current Dokploy application runs as one Node.js web container backed by Redis; replay ingestion adds separate PostgreSQL, object-storage, and worker responsibilities without replacing the profile system.

Important pieces:

- `app/page.tsx` and `app/api/resolve/route.ts` — resolve `Name#Tag` into the canonical PUUID profile URL.
- `app/profile/[puuid]/page.tsx` and `components/ProfileAnalysis.tsx` — persistent profile snapshot plus durable scan orchestration.
- `app/api/analyze/route.ts` and `app/api/analyze/[id]/route.ts` — create/reuse and poll server-owned analysis jobs that survive a closed tab.
- `app/api/match/route.ts` — single-match detail endpoint.
- `lib/valorant.ts` — external API access, match parsing, classification, RR calculations, and match detail construction.
- `lib/cache.ts` — Redis-backed match cache, player registry, and permanent RR ledger; filesystem fallback for local match caching.
- `lib/analysis-queue.ts` — serialized Redis analysis queue, per-PUUID deduplication, rate-limit retry, locking, and restart recovery.
- `lib/types.ts` — UI/application result contracts.
- `instrumentation.ts` and `instrumentation-node.ts` — Node-only queue recovery and background RR polling.
- `Dockerfile` — Node 22 Alpine, standalone Next.js output, `curl`, and a writable local match cache.

External match data currently comes from:

- HenrikDev for account lookup, match detail, stored matches, and MMR history.
- Tracker.gg for a more complete competitive match-ID history, with a `curl` fallback when Cloudflare blocks Node's `fetch`.
- Redis for durable RR history and shared immutable match caching.

### 1.2 Existing beta verdict logic

The canonical beta performance state uses four Henrik-backed per-match metrics:

1. Average combat score.
2. K/D.
3. Damage dealt minus damage received per round.
4. KAST: a round counts when the player killed, assisted, survived, or was traded within the versioned five-second window.

For each metric, the player's value is compared with a teammate benchmark equal to the midpoint of the other four teammates' mean and median. Three or four above-benchmark votes produce `above`; three or four below-benchmark votes produce `below`. A 2–2 split compares cumulative relative strength, with a two-point margin reserved for `neutral`.

The result and performance state produce these public buckets:

| Match result | Performance state | Bucket |
|---|---|---|
| Win | Above | `carried` |
| Win | Below | `got_carried` / Covered |
| Loss | Above | `dragged` / Stranded |
| Loss | Below | `costed` |
| Win or loss | Neutral | `neutral` |
| Draw | Any | `draw` |

Replay analysis remains additive evidence attached to the same match. It must not silently redefine these buckets, their four inputs, or their versioned behavior.

### 1.3 Existing deployment implications

The current web container has only Node.js and `curl`; it does not contain .NET. Henrik analysis executes through a durable but intentionally serialized server queue, while the RR poller also runs in the web process. The replay parser therefore must stay in its own resource-bounded worker and must not compete with interactive profile scans.

Replay parsing introduces materially different workload characteristics:

- Large uploads.
- CPU-intensive decompression and bit parsing.
- Temporary disk use.
- Patch-specific failures.
- Potentially large NDJSON output.
- Jobs lasting much longer than ordinary API calls.

These characteristics support isolating parsing from the existing web container.

## 2. Maintained ValorantReplayParser status

The maintained repository explicitly describes itself as early in development and says its public API is not stable.

At the inspected commit:

- The latest change added the VALORANT 13.02 payload transform.
- The repository's current build workflow passed.
- Recurring integration tests passed against the same commit.
- The project targets .NET 10.

The parser's own progress table says:

| Area | Upstream status |
|---|---|
| Player movement | Implemented |
| Agents | Implemented |
| Abilities | In progress |
| Gunplay | Implemented |
| Game state | Not complete |
| World state | Not complete |
| Stable public API | Not available |

The source contains more partial game-state support than the short progress table implies, but the table is an important warning: decoded descriptors are not the same as a complete, stable semantic model.

## 3. Running the parser against a `.vrf`

### 3.1 Requirements

- .NET 10 SDK for building or `dotnet run`.
- A readable `.vrf` replay file.
- A supported replay header/protocol/UE version.
- An exact registered transform for the replay branch.

### 3.2 Log mode

```bash
dotnet run \
  --project src/CliReader/CliReader.csproj \
  -- log /data/match.vrf
```

This logs decoded activity and a parse summary. It is useful for debugging, not as Carried's integration contract.

### 3.3 Structured export mode

```bash
dotnet run \
  --project src/CliReader/CliReader.csproj \
  -- export /data/match.vrf \
  --output /data/export \
  --profile viewer
```

Supported profiles:

- `default` — all registered categories; diagnostic fields disabled.
- `viewer` — all registered categories plus diagnostic field capture.

For Carried production ingestion, `default` should be preferred unless a specific normalizer feature needs diagnostics. Diagnostic fields can significantly increase output size.

### 3.4 Production publishing

A worker image should build a pinned parser commit and publish a self-contained Linux binary:

```bash
dotnet publish src/CliReader/CliReader.csproj \
  -c Release \
  -r linux-x64 \
  --self-contained true \
  -p:PublishSingleFile=true \
  -o /out
```

Runtime invocation:

```bash
/out/CliReader export /jobs/input/match.vrf \
  --output /jobs/output/job-id \
  --profile default
```

Pin the parser to a tested commit or image digest. Do not build automatically from the moving `main` branch on every Carried deploy.

## 4. Current JSON/event output

An export directory contains:

| File | Purpose |
|---|---|
| `manifest.json` | Export identity, schema, versions, source hash, duration, packet statistics, counts, discovered net fields, filtered-group summary, and limitations |
| `events.ndjson` | Actor lifecycle, decoded property groups, RPC events, and enriched shot events |
| `movement.ndjson` | Player movement samples |

### 4.1 Manifest

The current manifest schema version is `4`.

Important fields include:

- `schema_version`
- `source_file`
- `source_sha256`
- `source_size_bytes`
- `replay_build`
- `replay_version`
- `replay_changelist`
- `duration_ms`
- `parse_profile`
- `parser_assembly`
- `parser_version`
- packet and bunch statistics
- event counts
- discovered net-field export groups
- filtered export-group summaries
- explicit limitations

The manifest is written only after parsing finishes. The runner deletes an old manifest before beginning and writes the new manifest through a temporary file followed by an atomic move.

**Integration consequence:** `manifest.json` should be Carried's completion marker. NDJSON files can exist after a failed parse and must not be considered complete without a valid manifest.

### 4.2 `events.ndjson` discriminators

- `actor_spawned`
- `actor_closed`
- `export_group_received`
- `rpc_received`
- `valorant_shot_received`

### 4.3 `movement.ndjson` discriminator

- `remote_character_movement`

### 4.4 Export filtering behavior

- Undecoded export groups are omitted from `events.ndjson`.
- Decoded export groups whose payload is empty are also omitted.
- Their counts and representative paths are recorded in the manifest.
- RPC events are written even when `was_decoded` is false.
- Top-level export fields use snake case.
- C# decoded payload property names remain PascalCase.
- Unknown object graphs are depth- and collection-limited.

This mixed naming and the unstable payload types are additional reasons to normalize before Carried consumes the data.

## 5. Event and data capability assessment

### 5.1 Player identity

**Sources:**

- `BombPlayerStateDescriptor`
- `BaseReplayPlayerState`
- Actor/object GUID relationships

Potential fields include:

- `PlayerId`
- `CompetitiveTier`
- `Subject`
- `PlayerInfo`
- `SpawnedCharacter`
- `PossessedCharacter`
- spectator state
- ultimate state/points
- raw `UniqueId`
- raw obfuscated-player information

**Assessment: partial.**

`Subject` can potentially be joined to an authoritative roster, but this must be validated against a replay corpus. Unique ID structures and all-player obfuscated information remain raw. Competitive replays may not contain a human-readable Riot ID. Carried should join the replay `MatchID` with its existing Henrik match record and use that roster as the authoritative identity source.

Identity resolution should maintain time-aware mappings:

```text
player-state GUID → subject/player identity
player-state GUID → spawned/possessed character GUID
character GUID → agent class
character GUID → inventory/current equippable
```

### 5.2 Position

**Source:** `RemoteCharacterMovementReceived.Move.Position`

**Assessment: complete enough for analytics.**

VALORANT does not use ordinary Unreal `ReplicatedMovement` for players. It sends a remote-character-update RPC each tick. The update exists even when a player is stationary or dead.

Movement events expose:

- Replay time in milliseconds.
- Packet ID.
- Actor/object/channel GUIDs.
- Shooter character GUID.
- Update and move indexes.
- Position X/Y/Z.
- Timestamp and movement flags.

The parser emits only the latest move from each buffer of up to 16 past moves. Earlier buffered moves are discarded. This lowers temporal resolution compared with the complete encoded buffer.

### 5.3 Velocity

**Source:** movement `velocity`.

**Assessment: partial.**

Velocity is nullable. When absent, the analytics layer can derive approximate velocity and acceleration from neighboring position/time samples, with confidence reduced when the sample interval is large.

### 5.4 Yaw and pitch

**Source:** movement `yaw`, `pitch`, plus packed/raw angles.

**Assessment: complete enough for aim-orientation analysis.**

The event includes:

- Decoded yaw.
- Decoded pitch.
- Raw yaw and pitch.
- Packed angles.
- Rotation input.
- A yaw multiplier and movement variants.

These values still need coordinate-system normalization and validation before they are used as screen-space crosshair direction.

### 5.5 Shots

**Source:** `valorant_shot_received`, derived from `ReplayPlayContinuousEffectAtLocation`.

Potential shot fields include:

- Effect/source IDs.
- Replay and movement timestamps.
- Location.
- Rotation.
- Firing player-state GUID.
- Firing-state GUID.
- Attack vectors.
- Ammo remaining.
- Projectile count.
- Random seed.
- Tracer/burst/yaw-switch values.
- Equippable GUID/name/category/class.
- Primary, alternate, or unknown fire mode.

**Assessment: strong, but individual fields are nullable.**

Weapon enrichment attempts several paths:

1. Equippable included in the shot effect.
2. Equippable inferred from the firing-state outer chain.
3. Current equippable from player-state → character → inventory state.

### 5.6 Weapon state

**Sources:**

- `AresInventoryDescriptor`
- `AmmoComponentDescriptor`
- `EquippableStateMachineComponentDescriptor`
- Weapon/equippable actor paths
- Shot enrichment

**Assessment: partial to strong.**

The parser can expose current/new equippable, inventory-character linkage, ammo resource amount, state-machine state, and weapon identity. Some transition context and item-slot structures remain raw.

### 5.7 Damage

**Sources:**

- `MulticastNotifyDamage_Base`
- `MulticastNotifyDamage_Point`
- Combat round reports

Potential fields include:

- Damage taken and dealt.
- Delta life.
- Whether damage killed the target.
- Alive-after-damage/change.
- Event instigator and pawn.
- Damager and kill-credit player-state GUIDs.
- Victim character.
- Weapon/equippable.
- Damage type.
- Regional damage: normal/head/leg.
- Wall penetration.
- Falloff multiplier.
- Damaged bone.
- Impact/direction structures, currently raw in some paths.
- Assister and assisting weapon.
- Cumulative kill counters.
- Zoom/focus mode.
- Network timestamp.

**Assessment: strong but patch-sensitive.**

Some nested structures deliberately fall back to raw or captured payloads when a layout is not understood.

### 5.8 Kills

**Sources:**

- Damage event lethal flag.
- `MulticastNotifyKilledEnemy`.
- Temporary-death RPCs.
- Combat reports.

**Assessment: strong after identity resolution.**

The kill RPC directly exposes killer and killed character GUIDs plus multikill level. Damage events add weapon, region, and context. Carried must resolve GUIDs to stable players and correctly handle resurrection/temporary death behavior.

### 5.9 Rounds

**Sources:**

- `ClientRoundStart`
- `ClientResetRound`
- `MulticastEndRound`
- `MulticastSetPhase`
- `BombGameStateDescriptor`
- `AresRoundResults`

Potential information includes:

- Round number.
- Match/game phase.
- Phase timing.
- Winning team.
- Winning side/role.
- Round outcome.
- Match ID.

Round outcomes currently modeled are:

- Elimination.
- Defuse.
- Detonate.
- Time expired.
- Cheat.
- Surrender.

**Assessment: strong, with compatibility fallbacks.**

If the round-results nested layout changes, the compatible decoder can return a raw payload instead of typed results.

### 5.10 Abilities

**Sources:**

- Agent actor classes.
- Ability actor spawn/location/movement.
- Ability resource, cooldown, recharge, and charge components.
- Agent-specific descriptors.
- Ability activation RPC shells.

**Assessment: partial.**

All current agents have generic agent descriptors, but detailed ability modeling is concentrated in a subset, including several abilities for internal agent codenames corresponding to agents such as Cypher, Harbor, Viper, Phoenix, Neon, and Omen.

Ability actors can often provide useful spawn paths and `FRepMovement`, but the maintained parser does not yet provide one uniform event model containing caster, slot, target, start, end, affected area, and outcome for every ability.

Carried should not claim complete utility scoring until it has:

- A tested per-agent ability catalog.
- Reliable ownership attribution.
- Activation/end semantics.
- Effect geometry and vision-blocking state.
- Patch compatibility tests.

### 5.11 Spike state

**Sources:**

- `BombGameStateDescriptor.BombState`
- Round outcomes such as defuse/detonate.
- Spike equippable recognition.

**Assessment: partial.**

The maintained parser exposes a numeric bomb state and end-of-round Spike outcomes. It does not currently expose a complete stable model for:

- Pickup.
- Drop.
- Carrier changes.
- Plant begin/completion.
- Plant site.
- Defuse begin/progress/completion.
- Exact explosion timer.

These may be inferable from raw actors/RPCs, inventory state, and positions, but that requires additional reverse engineering and validation.

### 5.12 Visibility

The enum includes an `ExportCategory.Visibility`, but the maintained descriptor catalog does not implement a visibility event model.

**Assessment: unavailable directly.**

Visibility must be derived using:

- Player eye/camera origin.
- Yaw and pitch.
- Enemy positions and hit volumes.
- Static map collision/cover geometry.
- Dynamic doors or destructible geometry if relevant.
- Smokes and other vision blockers with active time and geometry.
- Nearsight, flash, reveal, and occlusion effects.
- Ray casting or another visibility solver.

Offangle publicly describes this same pattern: it projects movement and vision-blocking abilities into a 3D map and ray-casts to determine when an enemy is visible.

### 5.13 Positioning

**Assessment: derived, not emitted.**

Examples of metrics Carried could calculate after map/round normalization:

- Distance to nearest teammate and trade partner.
- Time spent isolated.
- Exposure to multiple enemy angles.
- Crossfire participation.
- Site-entry order.
- Post-plant positioning.
- Rotation timing.
- Distance from objective pressure.
- Survival value based on team economy and round state.
- Heatmaps and route distributions.

These require explicit product definitions. Position alone does not indicate whether a decision was good.

### 5.14 Engagements

**Assessment: derivable.**

There is no first-class engagement event. Construct engagements by temporally grouping:

- First mutual visibility.
- Shot events.
- Damage events.
- Kill/death events.
- Movement and aim direction.
- Nearby allies and enemies.
- Ability effects.
- Round state.

Possible derived metrics include:

- Time to first damage.
- Time to kill.
- Crosshair error at first visibility.
- Counter-strafe/movement state at first shot.
- First-bullet accuracy.
- Spray length and recoil error.
- Trade opportunity and conversion.
- Prefire classification.
- Multi-angle exposure.

### 5.15 Decision-making

**Assessment: unavailable directly and must remain explainable.**

Potential decision signals include:

- Taking an untradeable duel.
- Repeeking after contact.
- Rotating before sufficient information.
- Saving versus attempting an implausible retake.
- Entering without available teammate support.
- Holding unused utility at death.
- Utility timing relative to contact or execute.
- Giving up Spike control.
- Chasing kills after the round objective is secured.

These should be rule-based, evidence-backed observations before attempting one opaque aggregate “decision-making score.” Every conclusion should carry its supporting events and confidence.

## 6. Patch-specific payload transforms

The replay header contains an exact branch string such as:

```text
++Ares-Core+release-13.02
```

The `PayloadTransformRegistry` maps exact ordinal branch strings to implementations. At the inspected commit, transforms exist for:

- `++Ares-Core+release-12.10`
- `++Ares-Core+release-12.11`
- `++Ares-Core+release-13.00`
- `++Ares-Core+release-13.01`
- `++Ares-Core+release-13.02`

There is no nearest-version or semantic-version fallback.

For each property payload, the seed is:

```text
uint32(bitCount) XOR actorNetGuid
```

The transform copies and decodes the payload through a patch-specific seeded operation. The property decoder caches the selected transform for repeated use in the replay.

This means every relevant VALORANT patch can require rapid parser maintenance. Carried needs a visible unsupported-version state and must not promise immediate support for every new game patch.

## 7. Unsupported replay behavior

Before full parsing, `ValorantReplayReader` validates all of the following:

| Check | Current expected value |
|---|---|
| Local replay major/minor/patch | `5.3.2` |
| Game network protocol | `0` |
| Unreal Engine versions | UE4 `522`, UE5 `1009` |
| Replay branch transform | Exact registry entry required |

The metadata-only path can still return metadata plus an unsupported status. Full parsing throws `InvalidReplayInfoException` with a specific reason.

The CLI catches parser exceptions, logs `Failed to parse replay`, and exits with code `1`.

Normalized failure categories should include:

- `unsupported_replay_version`
- `invalid_replay_header`
- `invalid_replay_data`
- `resource_limit_exceeded`
- `parser_crashed`
- `normalization_failed`
- `storage_failed`

The API should return the detected replay branch and supported branches when safe, rather than a generic “analysis failed.”

## 8. Evaluation of integration modes

### 8.1 Separate local worker/service

**Recommendation: yes.**

Advantages:

- Fault isolation from Next.js.
- Independent CPU/memory/concurrency limits.
- Independent parser upgrades and rollbacks.
- Easier support for self-contained .NET images.
- Scalable worker replicas.
- Clear security boundary around untrusted uploads.
- Better observability for parser version and patch failures.

### 8.2 CLI subprocess

**Recommendation: yes, inside the first worker implementation.**

Advantages:

- Uses the parser's existing schema-versioned export.
- Avoids coupling the normalizer to unstable C# internals.
- Easy exit-code, stdout/stderr, timeout, and memory supervision.
- Easy to pin a binary/commit.

Disadvantages:

- Intermediate disk and NDJSON overhead.
- The current raw export is not tailored to Carried.
- Process startup overhead.

These costs are acceptable for an initial robust integration.

### 8.3 Background job

**Recommendation: required execution pattern.**

“Background job” and “separate service” answer different questions. The worker should consume background jobs from a durable queue.

Suggested lifecycle:

```text
created
→ uploading
→ queued
→ parsing
→ normalizing
→ enriching
→ ready

or

→ unsupported
→ failed
→ expired
```

Do not tie browser connectivity to job survival. The UI can poll job status or subscribe to status events separately.

### 8.4 Directly referenced .NET component

**Recommendation: not from the Next.js application.**

A future .NET worker can directly reference the parser projects and provide a custom event sink. This could eliminate large intermediate NDJSON files and reduce memory/disk use.

However, the worker must still emit the same Carried-owned contract. Parser types must remain behind an adapter because upstream explicitly says its API is unstable.

## 9. Proposed Dokploy topology

Dokploy supports multi-service Docker Compose deployments, per-service monitoring, environment variables, and named volumes.

Recommended services:

```text
carried-web
  Next.js application

carried-replay-worker
  .NET 10 parser + Carried normalizer
  no public HTTP route required

redis
  existing cache/ledger
  extended with a durable replay-job queue or paired with a dedicated queue

object storage
  preferred for .vrf input and normalized artifacts
  S3-compatible storage is preferable to shared local filesystem state
```

For an initial single-host deployment, a named shared volume can work, but object storage is the better long-term boundary because:

- Workers can scale across hosts.
- Deployments do not delete artifacts.
- Retention rules are easier.
- Uploads can bypass the Next.js container through signed URLs.
- Raw replay deletion can be audited.

Only the web service should be exposed through Traefik. The worker should be internal.

## 10. Stable normalized contract

Carried should own a versioned contract independent of parser classes.

Illustrative envelope:

```json
{
  "schemaVersion": "carried.replay.v1",
  "source": {
    "sha256": "...",
    "sizeBytes": 123456,
    "replayBuild": "++Ares-Core+release-13.02",
    "replayVersion": "13.2.0",
    "parserCommit": "7106d5a...",
    "parserVersion": "...",
    "parserExportSchema": 4,
    "matchId": "...",
    "durationMs": 2300000
  },
  "quality": {
    "status": "complete",
    "packetErrors": 0,
    "undecodedGroups": 42,
    "capabilities": {
      "identity": "partial",
      "movement": "complete",
      "aim": "partial",
      "shots": "complete",
      "damage": "complete",
      "rounds": "complete",
      "abilities": "partial",
      "spike": "partial",
      "visibility": "unavailable"
    }
  },
  "players": [],
  "rounds": [],
  "timeline": [],
  "derived": {
    "engagements": [],
    "metrics": [],
    "observations": []
  }
}
```

### 10.1 Recommended normalized entities

#### Player

- Stable replay-local player ID.
- PUUID/subject where resolved.
- Riot name/tag only from the authoritative match source.
- Team and side by round.
- Agent ID and internal class path.
- Identity confidence and provenance.

#### Round

- Round number.
- Start/end times.
- Attacker/defender team mapping.
- Winner and outcome.
- Economy/loadout when available.
- Spike timeline.

#### Movement sample

- Time.
- Player ID.
- Position.
- Velocity and whether observed or derived.
- Yaw and pitch.
- Movement/crouch/mode state.
- Alive status.

#### Shot

- Time and player.
- Weapon.
- Fire mode.
- Origin and aim orientation.
- Attack vectors.
- Ammo before/after when available.
- Movement state/speed at fire time.

#### Damage/kill

- Time.
- Attacker and victim.
- Weapon/damage type.
- Amount.
- Body region.
- Wall penetration.
- Lethal flag.
- Positions and visibility context added later.

#### Ability

- Time range.
- Caster, agent, slot, and ability ID.
- Position/trajectory/area.
- Activation confidence.
- Effect and affected players when derivable.

#### Spike

- State transition.
- Actor/player.
- Position/site.
- Observed versus inferred flag.

#### Engagement

- Participants.
- Visibility start.
- First shot/damage.
- End event.
- Aim and movement metrics.
- Trade context.
- Confidence.

### 10.2 Contract rules

- Use Carried semantic event names, not C# class names.
- Preserve raw GUIDs as optional provenance, not primary identity.
- Store timestamps in one documented replay-relative unit, preferably integer milliseconds.
- Store coordinates in one documented map/world coordinate system.
- Preserve `observed`, `derived`, and `inferred` provenance.
- Include confidence for heuristic identity, ability ownership, visibility, and decisions.
- Distinguish `null`, `unknown`, `not_decoded`, `unsupported`, and `not_applicable`.
- Make capability completeness explicit per artifact.
- Version the contract independently from the upstream parser schema.
- Keep normalizer compatibility tests using known `.vrf` fixtures.

## 11. Analytics layer required beyond parsing

### 11.1 Map normalization

Needed assets:

- Map identifier mapping from Unreal paths to public map IDs.
- World-to-minimap transform.
- 3D collision or simplified visibility geometry.
- Named zones/sites/chokes.
- Dynamic geometry behavior where relevant.

### 11.2 Visibility engine

Inputs:

- Player position and view orientation.
- Eye-height/camera assumptions.
- Enemy positions and character bounds.
- Map collision.
- Active vision blockers.
- Relevant status effects.

Outputs should be time ranges, not only booleans:

```text
viewer
target
visibleFromMs
visibleUntilMs
visibilityFraction
firstVisiblePoint
occluder/effect
confidence
```

### 11.3 Engagement construction

Start an engagement from first visibility, first shot, or first damage; merge events within documented time/proximity rules; end on death, disengagement, visibility loss timeout, or round end.

All thresholds should be versioned so historical reports remain reproducible.

### 11.4 Explainable scoring

Before altering the carried/costed verdict, replay metrics should be displayed as evidence:

- “Stopped before first shot in 7/9 rifle duels.”
- “Three deaths had no teammate within trade distance.”
- “Crosshair was 8.2° from the target at first visibility.”
- “Died with two utility charges unused.”
- “Rotated 11 seconds before confirmed site pressure.”

Once metrics are validated against a replay corpus and player feedback, Carried can introduce a separately versioned replay-informed score. The existing ACS verdict should remain available for comparison and backward compatibility.

## 12. Security and operations

Treat `.vrf` files as untrusted binary input.

Required controls:

- Maximum upload size.
- Magic/header validation, not extension alone.
- SHA-256 deduplication.
- Per-user rate limits and quotas.
- Worker timeouts.
- Container CPU and memory limits.
- Bounded output size.
- No shell interpolation of filenames.
- Random server-generated storage keys.
- Non-root worker container.
- Read-only root filesystem where practical.
- No public worker port.
- Raw replay retention/deletion policy.
- Parser version and error telemetry.
- Replay patch support dashboard.
- Optional malware scanning before parsing.

Do not include real local source paths in user-visible manifests.

## 13. Recommended implementation sequence

### Phase 0 — corpus and feasibility

1. Gather consented replay fixtures across supported patches, maps, modes, and agents.
2. Run the current CLI export.
3. Measure runtime, peak memory, disk output, and event counts.
4. Validate MatchID and player-subject joins against Henrik match data.
5. Produce a capability report per fixture.

### Phase 1 — infrastructure and normalization

1. Add replay upload storage.
2. Add a durable job model/queue.
3. Deploy a separate pinned parser worker.
4. Implement `carried.replay.v1` normalization.
5. Add unsupported-version and failure states.
6. Store normalized artifacts and short-lived raw parser exports.

No scoring changes in this phase.

### Phase 2 — factual replay report

Expose only highly reliable facts:

- Movement paths and heatmaps.
- Round timeline.
- Shots and damage.
- Kill/death/trade timeline.
- Weapon and movement-at-shot metrics.
- Explicit data-quality badges.

### Phase 3 — map/visibility analytics

1. Add map transforms and geometry.
2. Model smoke/vision-blocking abilities.
3. Validate ray-cast visibility against manually reviewed clips.
4. Build engagement windows.
5. Add reaction, crosshair, prefire, and exposure metrics.

### Phase 4 — utility and decisions

1. Complete an agent/ability catalog.
2. Validate ability ownership and lifecycle.
3. Add explainable utility metrics.
4. Define decision rules with evidence and confidence.

### Phase 5 — replay-informed verdict experiment

1. Version a new scoring model separately.
2. Run it in shadow mode beside the ACS result.
3. Compare discrepancies and manually review samples.
4. Calibrate by rank, role, agent, map, side, and economy.
5. Only then decide whether replay evidence modifies the public verdict.

## 14. Reference assessment

### Maintained primary parser

<https://github.com/michel-giehl/ValorantReplayParser>

Use this as the parser foundation. Pin a commit. Expect patch churn and unstable APIs.

### Movement parsing wiki

<https://github.com/michel-giehl/ValorantReplayParser/wiki/Movement-Parsing>

Authoritative for the current remote-character-update behavior and the latest-move-only limitation.

### ValorantReplayParserPlayground

<https://github.com/michel-giehl/ValorantReplayParserPlayground>

Archived on 2026-07-19. Its README says it is a proof of concept and should not be used in a real project. Useful for historical research only.

### ValorantWebReplayer

<https://github.com/talhakoek/ValorantWebReplayer>

Useful as a prototype demonstrating positions, round timelines, actor-spawn-based abilities, and heuristic team clustering. It uses a patched archived parser branch and heuristic extraction, so it should not become Carried's production dependency.

### FortniteReplayDecompressor

<https://github.com/Shiqan/FortniteReplayDecompressor>
<https://fortnitereplaydecompressor.readthedocs.io/en/latest/overview/>

Useful for understanding Unreal replay structure: metadata, chunks, checkpoints, incremental actor-channel state, replication, and Oodle decompression. It is architectural background, not a VALORANT semantic model.

### Offangle

<https://offangle.pro/>

Useful product/methodology reference. Its public explanation confirms that visibility metrics require a 3D map, projected movement/vision blockers, and ray casting beyond basic replay parsing.

### OP.GG VALORANT Replay

<https://op.gg/valorant/replay>

Useful product benchmark for replay reports, spray analysis, movement heatmaps, round flow, teamplay, utility utilization, and coaching output. Its public product surface does not document a reusable parser contract.

### Dokploy

<https://docs.dokploy.com/docs/core/docker-compose>

Dokploy supports the proposed multi-service Compose deployment, per-service monitoring, environment variables, and persistent named volumes.

## Final recommendation

Build the integration around this boundary:

```text
Carried web/API
    ↓ upload + job creation
durable storage + Redis job queue
    ↓
isolated .NET replay worker
    ↓ pinned CLI initially
Carried normalizer (`carried.replay.v1`)
    ↓
factual replay artifact
    ↓
separate versioned analytics layer
    ↓
replay evidence alongside the existing ACS verdict
```

This architecture preserves Carried's current behavior, isolates unstable patch-specific parsing, and creates a safe foundation for progressively adding aim, movement, visibility, positioning, engagement, utility, Spike, and decision-making analysis.
