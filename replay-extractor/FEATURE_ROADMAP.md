# Coachless for VALORANT — feature development

> **North star:** build a VALORANT-native, coachless replay analyst. Reconstruct every round from the replay, measure how each observable event changes the probability of winning the round and match, identify costly decisions, and link every coaching claim to the exact moment that supports it.
>
> **Beta posture:** build the complete product surface early, populate every slot that has trustworthy evidence, and label everything else `proxy` or `unavailable`. Human review improves accuracy after the breadth-first beta is usable.
>
> 1. Dig the dirt and make space: build durable intake, raw retention, provenance, version boundaries, job states, quarantine, and deployment foundations.
> 2. Fill the spaces with everything available from each replay, preserving source evidence and explicit missingness.
> 3. Organize the captured material into normalized facts, opportunities, exclusions, and per-match metric inputs.
> 4. Review every field, event, dot, number, join, exclusion, coverage value, and calculation against the fixture matrix and manual samples.
> 5. Use only approved facts and calculations to create sustainable analysis systems; match analysis precedes averages.
> 6. Only after those gates pass, develop VALORANT-native WPA and evidence-linked coaching inspired by xPeke/xPetu-style teaching and Coachless—not before.
>
The public match report, persistent upload progress, Riot-ID enrichment, registered metric catalog, 2D viewer shell, and reviewer lab may therefore ship before every decoder is complete. A visible slot is not a claim that its underlying metric is ready.

This document is the implementation contract for that product. It incorporates the publicly documented feature families of Leetify and SCOPE.GG as of 2026-08-01, but it does not copy their formulas, grades, language, or UI. CS2 concepts are translated into VALORANT-native definitions, especially for agents, abilities, ultimates, movement, economy, visibility, spike play, and round impact.

Public pages cannot reveal private models, undocumented experiments, or every paywalled presentation detail. “Parity” below therefore means the complete publicly documented feature set found in the source audit, plus the VALORANT-specific features required to make it useful.

## 1. Product doctrine

### 1.1 The match is the source unit

Every statistic begins as evidence from one match. The report must retain enough compact evidence to inspect the numerator, denominator, exclusions, and source events without trusting an opaque final number.

```text
replay events
  -> normalized facts
  -> opportunity rows
  -> per-round metrics
  -> per-match metrics
  -> validation
  -X-> career aggregates and learned models until the gates pass
```

Examples:

- Do not store only `trade_success_pct = 42.9`. Store every trade opportunity, who could trade, distance/visibility/time windows, attempt, result, and evidence event IDs.
- Do not store only `crosshair_placement = 6.2°`. Store each first-visibility sample, target, aim ray, target angular bounds, blockers, first damage time, and exclusions.
- Do not store only `utility_score = 71`. Store every ability charge, cast, affected player, duration, damage, information, displacement, assist, and unused resource.

### 1.2 Facts, estimates, and advice are different products

Every value has one of these labels:

- `exact`: directly decoded and reconciled against authoritative match state.
- `derived`: deterministic calculation over validated exact facts.
- `estimated`: model output with calibration version and uncertainty.
- `proxy`: incomplete substitute whose limitation is visible in the UI.
- `unavailable`: required evidence is absent; never replace this with zero.

The coach may only cite `exact`, `derived`, or sufficiently calibrated `estimated` values. A proxy can appear in a research view but cannot produce a confident mistake diagnosis.

### 1.3 Rich replay data is not literally unlimited

Retaining the `.vrf` removes the old re-upload limitation and lets us recompute future report versions. It does not make undecoded, unobserved, or counterfactual state factual. Parser coverage, packet loss, hidden intent, voice communication, player perception, and alternative actions remain real limits. The product must expose those limits instead of inventing certainty.

### 1.4 Identity and public naming

Replay `MatchID` and player PUUID are authoritative replay identifiers. Human-readable Riot IDs come from the product's match roster:

```text
replay MatchID -> match roster -> exact PUUID -> Name#Tag
```

Replay character paths contain developer codenames. They remain internal provenance only. Every API and user interface uses the maintained playable-agent catalog to render real names such as **Jett** and **Chamber**, never `Wushu`, `Deadeye`, or another codename.

### 1.5 Retention

Point 1 retains:

- `input.vrf`, the durable source used to populate and regenerate later schema versions.

Later points may additionally create:

- `analysis.json`, the versioned compact report and its evidence/opportunity rows.

Expanded parser events, movement exports, manifests, and logs are temporary unless research retention is explicitly enabled. A report commit must finish before temporary artifacts are removed.

## 2. What we are translating

### 2.1 Public Leetify feature families

Leetify publicly documents:

- automatic match reports, match history, player comparison, accomplishments, and shareable social summaries;
- scoreboard and win-impact rating with per-round and event-category breakdowns;
- Aim, Utility, Positioning/Map, Trading, Opening Duels, and Clutch skill areas;
- spotted-enemy accuracy, headshot accuracy, spray accuracy, counter-strafing, crosshair placement, time to damage, and time to kill;
- trade-kill and traded-death opportunities, attempts, and successes;
- flash assists, enemies/teammates flashed, blind duration, HE damage, unused utility, and defensive smokes that stop pushes;
- 2D replay, automatic highlights, best-round selection, and links from analysis to evidence;
- rank/pro benchmarks, percentile bands, progress/consistency, and correlations;
- post-match journal correlations;
- warmup, aim/utility practice, prefire, grenade learning, retakes, scrims, and practice servers.

### 2.2 Public SCOPE.GG feature families

SCOPE.GG publicly documents:

- match history, detailed scoreboard, ADR, K/D, KPR, KAST, and HLTV-style rating;
- aim rating, true hit-based HS%, accuracy, first-bullet accuracy, and median kill time/TTK;
- grenade damage, flash time, smokes used, ineffective grenades, team damage/flashes, and opponent flash examples;
- first duels, trades, clutches, multikills, smoke kills, flash assists, highlights, and situational mistakes;
- economy/buy types and mistakes such as overbuying on eco, missing a teammate drop, armor waste, and loadout errors;
- weapon kills/hits/usage;
- attack/defense splits, map performance, zones, position heatmaps, and map-specific mistakes;
- synchronized 2D replay with kill, clutch, bomb, and post-plant timeline navigation;
- progress windows, rank comparison, inferred role comparison, friends, sharing, and clips.

### 2.3 VALORANT translation rules

| CS2 concept | VALORANT-native implementation |
|---|---|
| T/CT | Attack/Defense per round, including overtime side swaps |
| Bomb | Spike possession, plant, tap, stick, defuse, detonation, drop, pickup, and denial |
| Grenade count | Agent/ability-specific charges, purchases, regeneration, cooldowns, signature rules, and ultimate points |
| Flash quality | Blind duration and recipients plus assisted space, duel conversion, team-blind cost, and agent-specific delivery |
| Smoke quality | Choke coverage, vision denial, push delay, crossing enabled, one-way exposure, and deaths through/around smoke |
| HE damage | Damaging-ability output, displacement, vulnerable amplification, denial time, and friendly cost where applicable |
| Counter-strafe | Weapon- and state-specific movement error at first shot; VALORANT deadzoning is measured directly |
| Economy round | Eco, force, half, full, bonus, anti-eco, ultimate-assisted buy, and save classification from the whole team loadout |
| Saved weapon | Preserved weapon/armor/abilities/credits and their next-round value |
| Role | Actual agent plus observed behavior; never force VALORANT agents into CS2 “rifler/sniper” labels |
| Rating | Carried round/match impact derived from calibrated VALORANT round win probability, not HLTV or Leetify weights |

## 3. Metric data contract

Every metric definition is registered once and versioned. A per-player match result uses this shape:

```json
{
  "metricId": "combat.first_bullet_accuracy",
  "definitionVersion": "1.0.0",
  "scope": "match.player",
  "status": "derived",
  "value": 31.4,
  "unit": "percent",
  "numerator": 11,
  "denominator": 35,
  "sampleSize": 35,
  "eligibility": "first eligible firearm shot in each validated firing sequence",
  "exclusions": ["shotgun pellets", "ability projectiles", "unresolved owner"],
  "coverage": 0.97,
  "confidence": null,
  "evidenceIds": ["round-4:shot-18"],
  "parserBuild": "...",
  "gamePatch": "..."
}
```

Required rules:

1. Ratios store numerator and denominator, not only the percentage.
2. Distributions store eligible samples or a mergeable sketch, count, median, quantiles, and exclusions.
3. All facts include match, round, game time, player, team, agent, source event, and parser provenance.
4. Metrics that depend on map/weapon/agent catalogs record those catalog versions.
5. Formula changes create a new `definitionVersion`; old values are never silently reinterpreted.
6. `coverage < 1` is visible. Missing evidence cannot become a zero or a negative coaching signal.
7. Each diagnosis links to one or more evidence IDs that the 2D replay can seek to.

## 4. Required individual-match fact model

These normalized tables come before feature calculations.

| Fact table | Required fields |
|---|---|
| `matches` | match ID, replay/build/patch, queue, map, region when known, start/end, regulation/OT, score, winner, surrender/remake, completeness |
| `players` | PUUID, resolved Riot ID, team, real agent display name, party only when authoritative, roster coverage |
| `rounds` | number, side by team, start/freeze/end, winner, end reason, score before/after, spike state, completeness |
| `player_round_state` | alive, HP, armor, position, facing, weapon, ammo, credits, inventory, ability charges/cooldowns, ult points/state at checkpoints |
| `movement_segments` | start/end, path, velocity/acceleration, stance, airborne/crouched, teleport/dash state, movement modifiers |
| `visibility_windows` | viewer, target, first/last visible, angular bounds, occluder, smoke/blind/nearsight state, confidence |
| `shots` | shooter, weapon/fire mode, sequence, time, origin, aim vector, movement/error state, ammo, target candidates |
| `impacts` | shot link, world position, surface/penetration, target/body region when hit, damage link |
| `damage_events` | source/target, amount before/after mitigation, weapon/ability, body region, wallbang, lethal, assist lineage |
| `kills` | killer, victim, assists and assist types, weapon/ability, headshot, wallbang, positions, trade lineage |
| `ability_lifecycle` | owner, agent, ability, resource source, purchase/charge/cooldown, cast, projectile/area, active window, affected players, destroy/expire |
| `status_effects` | source/target, effect type, strength, start/end, cleanse/block, overlap attribution |
| `spike_events` | carrier changes, drop/pickup, plant start/cancel/complete, site, taps, defuse start/cancel/half/complete, detonation |
| `economy_events` | credits before/after, purchases/sells/drops/pickups, weapon/armor/ability value, saved inventory, team loadout value |
| `communications` | only replay-observable pings or markers; voice intent is explicitly unavailable |

For each table we also store completeness, parser source, unsupported layouts, and orphan records. A round is not “valid” merely because it has some events.

## 5. Individual-match metric registry

All entries below are calculated for a single match first. “Later” means a dependency is not decoded yet—not permission to substitute an average or guess.

Notation: `R` = validated rounds played, `K/D/A` = kills/deaths/assists, `Σ` = total, `med` = median of eligible opportunity samples.

### 5.1 Match, scoreboard, and participation

| Metric family | Per-match values and definitions | Dependency |
|---|---|---|
| Result | score, result, regulation/OT rounds, attack/defense rounds and wins, round-win % by side | Round lifecycle |
| Combat totals | K, D, assists split into damage/utility/smoke/recon/control where evidence supports it | Kill/assist lineage |
| Ratios | `K/D`, `(K+A)/D`, `K/R`, `D/R`, `A/R` with zero-denominator handling | Valid rounds |
| Damage | dealt/taken, ADR=`damage/R`, damage/kill, damage differential=`(dealt-taken)/R`, nonlethal damage, overkill separated | Damage reconciliation |
| KAST-R | `% rounds with kill OR assist OR survival OR death traded`; store each component and overlap | Trades + rounds |
| Survival | rounds survived, survival %, time alive, save attempts/successes, value preserved | Round + economy |
| Score | Riot scoreboard/ACS when decoded as a fact; never reverse-engineer it and call it exact | Scoreboard state |
| Participation | rounds connected/active, AFK/disconnect periods, invalid/partial rounds | Player lifecycle |

### 5.2 Weapon, hit, and aim mechanics

| Metric family | Per-match values and definitions | Dependency |
|---|---|---|
| Weapon ledger | equip time, shots, first shots, impacts, hit-shots, hits, head/body/leg hits, damage, kills, wallbangs, multikills per weapon/fire mode | Weapon catalog + joins |
| Hit accuracy | `hit-shots / eligible shots`; pellet weapons also report pellet accuracy separately | Shot-impact join |
| True HS% | `head hits / all enemy hits`; report kill-HS%=`headshot kills/K` separately | Body-region hits |
| First-bullet accuracy | successful first shots / eligible firing sequences; sequence gap is weapon-specific and versioned | Sequence model |
| Spotted accuracy | hit-shots / shots fired during validated enemy-visible windows | Visibility engine |
| Burst/spray | sequences grouped by weapon and fire gap; sequences, shots, hits, damage, kills and accuracy for tap/2-shot/burst/spray bins | Weapon sequence rules |
| Spray control | angular deviation from expected recoil path and target hitbox over shot index; do not infer from damage alone | Impact points + recoil catalog |
| Spray transfer | target switch during one spray, transfer angle/time, hits before/after switch, conversion | Target attribution |
| TTD | `med(first damage - first valid visibility)`; publish distribution and exclusions | Visibility engine |
| TTK | `med(lethal damage - first valid visibility)` for kills; publish non-kill engagement duration separately | Visibility engine |
| Reaction | input/aim response after first visibility, separate from TTD; exclude prefire and already-firing windows | Visibility + aim path |
| Crosshair placement | minimum angular correction from aim ray at first visibility to target hittable angular volume; median and quantiles | Geometry + visibility |
| Flicks | correction angle, angular speed, overshoot, settle time, result for eligible target acquisitions | High-rate facing + visibility |
| Prefire | first shot before or within the calibrated visibility/input latency window, with target/site evidence | Visibility + latency policy |
| Wallbang/smoke combat | attempts, damage, kills, accuracy through penetrable surfaces and dynamic smokes | Impacts + blockers |

### 5.3 Movement and gunfight readiness

| Metric family | Per-match values and definitions | Dependency |
|---|---|---|
| Movement at shot | speed, normalized max-weapon speed, acceleration, stance, airborne state, movement-error eligibility for every shot | Movement + weapon rules |
| Stopped first shots | first shots below the weapon's accurate-movement threshold / eligible first shots | Weapon accuracy catalog |
| Counter-strafe/deadzone | release/reversal-to-accurate-shot time, overshoot, correct/early/late classifications | Input-quality movement samples |
| Peek mechanics | peek start, first exposure, first shot, max speed, exposure duration, wide/close/jiggle/swing classification | Geometry + visibility |
| Duel readiness | weapon ready, reload/swap state, crosshair error, movement error and ability lock at first contact | Full state timeline |
| Crouch/jump behavior | crouch-entry timing, crouch-shot %, jump/air shots, accuracy and outcomes | Stance state |
| Route movement | distance, idle time, rotation start/end, site arrival, repeated path segments, noise-producing movement if decoded | Spatial map model |

### 5.4 Duels, openings, trades, and teamwork

| Metric family | Per-match values and definitions | Dependency |
|---|---|---|
| Engagements | target-resolved engagement start/end, participants, first damage, total damage, result and disengage | Visibility + damage |
| Opening duels | first opposing-player kill of each round; attempts/opportunities, wins, losses, success %, death traded, team conversion | Round + kill lineage |
| First contact | first visibility/damage contact even when no kill; player/team contact rate and outcome | Visibility engine |
| Entry | first player creating validated site/choke space, entry duel, entry success, team follow distance/time | Map zones + visibility |
| Trade-kill opportunity | teammate dies and player can plausibly damage killer within versioned time, distance, route, visibility, and alive-state constraints | Geometry + kill lineage |
| Trade attempt | eligible trader fires at/damages killer inside the window | Target attribution |
| Trade success | killer dies to eligible trader inside the window; report opportunities, attempts, successes and both conversion rates | Kill lineage |
| Traded death | same opportunity/attempt/success ledger viewed from the dead player's perspective | Same trade engine |
| Assisted damage | damage contribution to eventual kill, time decay if used only in impact attribution, and actual assist credit kept separate | Damage lineage |
| Support | flash/recon/control/smoke/heal assist, crossfire presence, spacing, double-swing and bait/isolation evidence | Ability + spatial state |
| Isolation | death with no teammate able to trade under the explicit opportunity model | Trade opportunity engine |

### 5.5 Round impact, clutch, and spike play

| Metric family | Per-match values and definitions | Dependency |
|---|---|---|
| Multikills | 2K/3K/4K/5K/6K counts, timing, round outcome, traded sequence | Round kills |
| Clutch opportunity | player becomes last alive versus N opponents; record start state, equipment, HP, time, spike and positions | State timeline |
| Clutch outcome | 1v1…1v5 attempts/wins/losses, kills, plant/defuse path, expected win probability and WPA | Validated state + WPA |
| Conversion/throw | highest and lowest round-win probability, maximum gain/loss, lead converted, comeback, anti-eco loss | Calibrated WPA |
| Post-plant | plants, survival to plant, post-plant advantage, hold time, denial, lineup involvement, win/loss | Spike + spatial + ability |
| Retake | retake entries, time available, first contact, utility, kills, defuse progress and success | Spike + state timeline |
| Plant quality | site, time, plant position, exposure, teammate coverage, playable post-plant options | Geometry + counterfactual model |
| Defuse decisions | taps/sticks/cancels/half, cover, remaining time, fake response and outcome | Spike timeline |
| Save/hunt | save decision point, exit kills/deaths, preserved value, enemy economy damage, round/match WPA | Economy + WPA |
| Round contribution | event-level positive/negative WPA by damage, kill/death, trade, ability, spike, save and unattributed state change | WPA attribution |

### 5.6 Economy

| Metric family | Per-match values and definitions | Dependency |
|---|---|---|
| Team buy type | eco/force/half/full/bonus/anti-eco/ultimate-assisted, derived from all five players' weapon, armor, ability, credits and saved gear | Economy catalog |
| Personal loadout | spend, starting/effective loadout value, saved/picked-up/dropped value, weapon/armor/ability completeness | Inventory lifecycle |
| Efficiency | damage and kills per 1,000 credits of effective resources; also round-win/WPA per loadout state | Economy + impact |
| Buy coordination | player value versus team distribution, mismatched buy, missing requested/possible drop only when observable | Team economy |
| Waste | sold/lost purchases, unused purchased abilities on death/end, avoidable rebuy, discarded weapon value | Full lifecycle |
| Eco outcomes | eco wins, force wins, bonus conversion, anti-eco losses, upgraded weapon recovery, economic damage dealt | Round + buy type |
| Save value | resources carried forward and actual next-round use/value, not merely survival | Cross-round state |

CS2 armor-replenishment rules do not transfer. VALORANT economy mistakes get their own exact rules and are never inferred from a CS2 dollar threshold.

### 5.7 Abilities and ultimates

There is no honest single generic “grenade” model for VALORANT. Each ability declares semantic capabilities such as `damage`, `blind`, `smoke`, `reveal`, `stun`, `slow`, `vulnerable`, `suppress`, `heal`, `resurrect`, `mobility`, `teleport`, `wall`, `trap`, `decoy`, `displace`, `detain`, or `weapon_override`.

| Metric family | Per-match values and definitions | Dependency |
|---|---|---|
| Resource use | charges available/acquired/purchased, casts, successful activations, regenerated charges, unused charges on death/end, credits left unused | Per-agent lifecycle |
| Ultimate economy | points earned/lost, ult-ready rounds, time held, opportunities, casts, affected players, round result and WPA | Ult state |
| Damage utility | damage, kills, assists, targets, damage/cast, displacement/denial duration, amplified damage lineage | Ability semantics |
| Flash/blind | enemies and teammates blinded/cast, effective blind duration, assisted engagements/kills, self/team cost, dodge/turn evidence | Status effects + visibility |
| Smoke/vision | active seconds, choke/site coverage, enemies delayed/crossing enabled, fights through edge, teammate obstruction cost | Dynamic visibility + zones |
| Recon/info | enemies revealed/detected, reveal seconds, unique information, teammate response, assisted damage/kills, false/decoy information | Team knowledge model |
| Control | stun/slow/suppress/vulnerable/nearsight/detain duration, affected enemies, follow-up time, converted damage/kills, amplification | Status lineage |
| Sustain | healing/armor/prevention, effective versus overheal, life extended, duel/round contribution | HP lineage |
| Space creation | enemies displaced, angles cleared, teammate entry enabled, site/choke control seconds, resulting duel advantage | Counterfactual spatial model |
| Defensive objects | wall/trap/turret/object HP, damage absorbed, detections, time bought, paths denied, destroyed/expired unused | Object lifecycle |
| Mobility | entry/escape/reposition casts, distance, exposure changed, duel result, survival and WPA | Movement + visibility |
| Post-plant/retake utility | delay seconds, defuse interruption, lineup timing, site access enabled/denied, round contribution | Spike + zones |
| Team interaction | friendly blind/damage/block/displacement when applicable, overlapping duplicate utility, combined setup conversion | Ability overlap model |

Only after these match facts validate may we build agent/role-normalized Utility Quantity and Utility Quality scores. A fixed “three grenades per round” target is invalid for VALORANT.

### 5.8 Spatial, map, and 2D replay

| Feature | Individual-match output | Dependency |
|---|---|---|
| Heatmaps | positions, kills, deaths, damage, first contacts, utility, spike actions, rotations and idle time by round/side/player/team | Map transforms |
| Zone performance | visits, fights, K/D, damage differential, survival, control time and round conversion by validated named region | Region catalog |
| Site execution | first contact, entry path/timing, utility sequence, spacing, plant, post-plant setup and result | Full round facts |
| Defense | setup, anchor/rotator positions, contact response, site hold/retake/save transition | Full round facts |
| Rotation | trigger, start time, path, arrival, false rotation, late/early evidence and WPA | State + counterfactual model |
| 2D replay | seekable rounds with positions/facing, LOS, HP/armor, loadout, shots/impacts, damage/kills, abilities/statuses, spike and event feed | Compact timeline |
| Evidence links | every metric sample, highlight, mistake, clutch, opening and WPA swing opens the correct replay time | Stable evidence IDs |

### 5.9 Highlights, mistakes, and coaching artifacts

The match report may identify these before any career average exists:

- best/worst rounds by validated round contribution;
- aces and multikills, clutches, opening sequences, trade chains, utility combinations, spike plays, smoke/wall kills, and high-value saves;
- largest positive/negative round- and match-WPA changes;
- deterministic mistakes such as team blinds, unused purchased utility, missed trade opportunities, isolated deaths, invalid buys, failed spike timing, or ability overlap—only when every rule input is present;
- model-assisted decision mistakes such as an overpeek, premature rotate, poor save/hunt, low-value ultimate, or unsafe plant—only with an explicit feasible alternative and uncertainty.

Each coaching artifact contains:

```text
what happened
when and where
observed player/team state
actual action
best supported alternative (if modeled)
round WPA and match WPA change
confidence + model/calibration version
why the model believes it mattered
evidence/replay link
one actionable next-match cue
```

The system says “this action reduced the model's estimated win probability” unless a validated counterfactual supports the stronger claim “this decision cost.” It never claims to know player intent or unheard communication.

## 6. Carried win-probability and decision-impact engine

This is the differentiating product, not a renamed third-party rating.

### 6.1 Two probabilities

1. `RWP(t)`: probability the player's team wins the current round from observable state at time `t`.
2. `MWP(t)`: probability the player's team wins the match, using score, side schedule, current RWP, next-round economy/loadouts, saved resources, ult states, overtime rules, map, queue, and patch.

Required state includes time, alive players, HP/armor, positions, facing/visibility, weapons/ammo, credits and inventory, ability charges/objects/statuses, ult state, spike state/timer/site, score/side, and data-coverage flags.

### 6.2 Event-level WPA

For an isolated normalized transition `e`:

```text
round_WPA(e) = RWP(state_after_e) - RWP(state_before_e)
match_WPA(e) = MWP(state_after_e) - MWP(state_before_e)
```

The engine assigns credit/debit to damage contributors, killer/victim, trade participants, utility enablers, objective actors, savers/hunters, and an `unattributed/team-state` bucket. Attribution must conserve the modeled state change; it cannot award the same delta in full to multiple players.

Round contribution is the sum of attributed event deltas plus explicitly disclosed terminal/objective allocation. The two teams' event impact is zero-sum for the same modeled transition, subject only to rounding.

### 6.3 Decisions and counterfactual impact

Event WPA is not automatically causal decision quality. A kill changes predicted win probability; it does not prove the preceding peek was optimal. Decision coaching requires a second model:

```text
decision_value(actual) = E[RWP after actual action | pre-action state]
regret = max over feasible actions E[RWP after action | pre-action state]
         - decision_value(actual)
```

Feasible actions are state-specific: hold, swing, reposition, rotate, save, tap/stick, plant at a reachable location, use an available ability, or preserve it. They cannot include information the player could not observe, physically impossible timing, or an agent ability/loadout the player did not have.

Until this counterfactual model passes validation, the UI shows event WPA and factual mistakes only. It does not label tactical decisions as wrong.

### 6.4 Training and calibration gates

The model cannot ship because it produces plausible charts. It must pass:

- replay-state leakage tests: no post-event or enemy-hidden information enters a player-information counterfactual;
- chronological train/validation/test splits and holdout patches/maps/ranks;
- log loss, Brier score, ROC/PR where relevant, and expected calibration error;
- calibration plots by probability band, patch, map, side, rank, agent, buy type, player-count state, round time, and spike phase;
- comparison with simple baselines such as alive count + HP + equipment + time;
- stability tests across patches and explicit expiration/retraining rules;
- manual expert review of the largest positive/negative samples;
- attribution conservation and symmetry tests;
- minimum support and confidence thresholds for every coaching label.

Accuracy alone is insufficient. A 70% prediction must resolve near 70% wins in the applicable holdout slice.

## 7. Validation before averages

### Gate A — parser and fact completeness

- Match ID, build/patch, map, queue, score, result, all rounds, both sides, and all ten expected PUUIDs reconcile.
- Real agent names and team assignments match the roster/scoreboard.
- Shots, impacts, damage, kills, assists, inventory, economy, spike, movement, and supported abilities reconcile with manual replay fixtures.
- Packet gaps, unsupported event layouts, disconnects, remakes, resurrections, overtime, and alternate modes are flagged.
- Each ability ships behind an agent/patch capability fixture; “ability category exists” is not proof of semantic completeness.

### Gate B — calculation correctness

- Metric registry definitions, eligibility, exclusions, units, and denominator rules are reviewed and frozen per version.
- Golden fixtures cover zero denominators, multikills, simultaneous trades, assists, wallbangs, shotgun pellets, alt fire, resurrections, overtime, saves, plants/defuses, and each supported ability.
- Property tests enforce bounds and identities: successes ≤ attempts ≤ opportunities; side rounds sum to rounds; damage lineage reconciles; impact attribution conserves delta.
- Automated values are compared to scoreboard, event export, 2D replay, and manual frame/timestamp review.
- Medians/quantiles are computed from eligible samples. Percentages are never averaged without their weights.
- A metric remains `proxy` or `unavailable` until its gate passes.

### Gate C — model validity

- RWP/MWP pass calibration and leakage requirements.
- Counterfactual alternatives are feasible and evaluated from player-observable information.
- Model uncertainty and unsupported state suppress advice.
- No composite Aim/Utility/Positioning/Impact score ships before its components are stable.

Only after Gates A–C pass for a metric may it enter aggregation.

## 8. Aggregates and benchmarks — deliberately blocked

This phase starts only after the individual-match registry is trustworthy.

### 8.1 Correct aggregation

- Count/rate metrics aggregate totals: `Σ numerator / Σ denominator`, not mean of match percentages.
- Per-round metrics use `Σ value numerator / Σ valid rounds` where defined.
- Timing/angle distributions merge raw samples or sketches; do not average match medians and call the result a player median.
- Every trend is segmented by compatible definition version, patch, map, agent, role, side, queue, weapon, and rank where relevant.
- Show sample size, coverage, date range, and uncertainty. Enforce minimum match/round/opportunity counts.

### 8.2 Products unlocked after aggregation

- career trends and current-vs-previous windows;
- map, side, zone, agent, role, ability, weapon, and buy-type performance;
- consistency and form;
- friend/team comparison and shareable accomplishments;
- rank/pro benchmarks, percentiles, and distributions;
- Carried Aim, Movement, Utility, Positioning, Teamplay, Clutch, Economy, and Impact categories;
- post-match journal and automatic correlations with confidence intervals;
- personalized priorities based on repeated, validated mistakes;
- pre-match scouting and opponent tendencies where policy and data permit.

Benchmark bands are presentation over Carried's own VALORANT corpus. We will not import Leetify's z-scores, percentile cutoffs, or SCOPE.GG/HLTV ratings as our ground truth.

## 9. Product surfaces

1. **Career:** replay-backed match history and analysis status. Aggregate progress remains hidden until unlocked.
2. **Match overview:** scoreline, all-ten-player factual scoreboard, coverage, round impact timeline, strengths, and mistakes.
3. **Rounds:** result, state changes, openings, trades, clutches, economy, spike, abilities, and WPA ledger.
4. **Combat:** weapon ledger, aim, timing, movement, duel, and target-resolved samples.
5. **Teamplay:** spacing, trades, assisted engagements, crossfires, entry/support and isolation.
6. **Utility:** agent-native ability and ultimate lifecycle with outcome/effect evidence.
7. **Economy:** buy classification, coordination, efficiency, saves, waste, and round outcomes.
8. **Map:** heatmaps, zones, routes, executes, holds, rotations, post-plants, and retakes.
9. **2D replay:** synchronized evidence viewer reachable from every stat and coaching claim.
10. **Coach:** largest correctable decisions by estimated regret, exact evidence, uncertainty, and one practice cue.
11. **Highlights:** best rounds and plays ranked by context-aware impact, with share/export hooks.
12. **Progress:** averages, benchmarks, correlations, journal, and goals only after the aggregation gate.
13. **Practice ecosystem:** VALORANT ability lineup library, tactical board, drills, and review playlists. These complement replay analysis; they are not fabricated replay statistics.

Live in-game coaching is intentionally outside the first scope. Post-match replay analysis is more complete, easier to validate, and avoids presenting hidden replay information during competition.

## 10. Implementation order

### Milestone 0 — current foundation

- Batch `.vrf` ingestion, duplicate reuse, match/PUUID report indexing, roster enrichment, real agent-name resolution, retained replay, compact schema upgrades.
- Correct the remaining roadmap/implementation inconsistencies and validate the latest-patch replay corpus.

### Milestone 1 — normalized match and round ledger

- Implement the fact tables in section 4 and explicit completeness flags.
- Reconcile every match/round/player against score and roster.
- Emit per-player-per-round rows plus match totals; no grades or career averages.

### Milestone 2 — exact combat, weapon, economy, trade, clutch, and spike metrics

- Implement sections 5.1, exact portions of 5.2, 5.4, 5.5, and 5.6.
- Build evidence IDs and golden fixtures alongside each formula.
- Add the factual Match, Rounds, Combat, Teamplay, and Economy views.

### Milestone 3 — compact spatial timeline and 2D replay

- Map transforms, paths, positions/facing, zones, event tracks and seek links.
- Heatmaps and exact spatial facts without tactical judgments.

### Milestone 4 — per-agent ability semantics

- Versioned ability catalog and lifecycle normalizer.
- Ship agent-by-agent/ability-by-ability behind capability flags.
- Add exact utility/status/spike interactions and factual mistakes.

### Milestone 5 — visibility, impact points, and advanced mechanics

- Static geometry, dynamic smokes/walls, blinds/nearsight, player volumes, first-visibility windows.
- Unlock spotted accuracy, true TTD/TTK/reaction/crosshair placement, peeks, spray paths and opportunity-aware trades.

### Milestone 6 — round and match win probability

- Establish simple baselines, then RWP/MWP with calibration and attribution.
- Ship per-round/event WPA only after Gate C; keep it clearly estimated.

### Milestone 7 — counterfactual coach

- Define decision checkpoints and feasible actions.
- Validate regret estimates, evidence explanations, suppression thresholds, and expert review.
- Rank correctable mistakes within one match; do not use career averages yet.

### Milestone 8 — aggregates, benchmarks, composite scores, and personalization

- Unlock only validated metric IDs.
- Build correct weighted aggregation, cohorts, confidence, progress, correlations, benchmarks and recurring coaching priorities.

### Milestone 9 — parity-adjacent products

- Automatic clips, sharing/social, journal, prematch scouting, tactical board, lineup learning, review drills, and optional training integrations.

## 11. Immediate acceptance test

Before expanding the current report, run at least three latest-patch matches through this checklist:

1. Replay build, patch, map, queue, match ID, score, result, round count, and overtime are correct.
2. All ten PUUIDs, teams, Riot IDs, and real agent display names match the scoreboard.
3. Round boundaries, side assignment, winner, end reason, deaths, resurrections, plants and defuses are correct.
4. Shot, hit, damage, kill, movement, weapon and available economy counts are plausible and their orphan/coverage rates are visible.
5. The retained `.vrf` can regenerate a new schema; expanded temporary files disappear only after the compact report commits.
6. Every displayed metric has a definition version, status, numerator/denominator or distribution count, coverage, and evidence IDs.

Then implement **Milestone 1**, not benchmark bars. The normalized match/round ledger is the prerequisite for almost every Leetify/SCOPE.GG-equivalent feature and for our stronger Coachless-style WPA product.

## 12. Public source audit

Primary product sources used for the feature inventory:

### Leetify

- [Stats Glossary](https://leetify.com/blog/leetify-stats-glossary/) — aim, utility, trade, and timing definitions.
- [Leetify Rating explained](https://leetify.com/blog/leetify-rating-explained/) and [2026 rating update](https://leetify.com/blog/leetify-rating-update-2026-02-25/) — round win probability, economy/alive state, saves, objective handling, and event attribution.
- [Rating breakdown](https://leetify.com/blog/rating-breakdown/) — per-round and contribution-category presentation.
- [Introducing Leetify Rating](https://leetify.com/blog/introducing-leetify-rating/) — Aim, Utility, Clutch, Map, Trading, and Opening Duel skill families.
- [Utility ratings](https://leetify.com/blog/utility-ratings/) — utility quantity/quality components and benchmark normalization.
- [Updated CS2 benchmarks](https://leetify.com/blog/cs2-benchmarks/) and [Performance Metric Tool guidelines](https://leetify.com/blog/performance-metric-tool-guidelines/) — benchmark bands and weighted aggregation examples.
- [Training collaboration](https://leetify.com/blog/scl-training-collab/) — warmup, aim/utility drills, prefire, grenade learning, retakes, practice, and scrims.
- [Improved highlights](https://leetify.com/blog/improved-highlight-selection/), [Post-Match Journal](https://leetify.com/blog/post-match-journal/), and [Home/social](https://leetify.com/blog/our-new-home-page-a-place-to-celebrate-accomplishments/) — clips, correlations, accomplishments, friends, and sharing.

### SCOPE.GG

- [SCOPE.GG product page](https://scope.gg/) — current scoreboard, aim, grenade, map, progress, replay, mistakes, clips, and comparison surfaces.
- [CS2 support overview](https://blog.scope.gg/scopegg-cs2-en/) — Aim & Grenades, Clutches, Economy, Heat Maps, First Duels, Highlights, Mistakes, and 2D replay.
- [Headshot/aim statistics](https://scope.gg/headshot-stats/) — hit-based HS%, TTK, aim metrics, rank benchmarks, and aim rating.
- [Statistics update](https://blog.scope.gg/update001-en/) — median kill time, accuracy, first-bullet accuracy, utility, economy classes, weapons, map areas, and clutches.
- [Grenade effectiveness](https://blog.scope.gg/scopegg-update-009s-en/) — grenade damage, flash duration, ineffective utility, and friendly effects.
- [Performance, highlights, and roles](https://blog.scope.gg/scope-gg-004-en/) — match highlights, trades, flash assists, situational mistakes, replay evidence, inferred roles, and rank comparison.
- [Economy mistakes](https://blog.scope.gg/armor-replenish-mistakes-en/) — economic error categories and evidence-based mistake presentation.
- [Replay/dashboard update](https://blog.scope.gg/scopegg-update-009-en/) — side scoreboards, replay kills/clutches, post-plant navigation, heatmaps, and sharing.

### Coachless inspiration

- [Coachless](https://coachless.gg/) provides the product inspiration for using win-probability-added analysis rather than raw outcome rates. Carried must develop and validate its own VALORANT models, disclose observational limitations, and distinguish event WPA from causal counterfactual decision quality.
