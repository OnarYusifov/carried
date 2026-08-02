import {
  metricRegistryVersion,
  type MetricDefinition,
  type MetricDomain,
} from "./contracts";

type MetricSeed = Omit<MetricDefinition, "registryVersion" | "version" | "domain"> & {
  version?: string;
};

function domain(domainName: MetricDomain, seeds: MetricSeed[]): MetricDefinition[] {
  return seeds.map((seed) => ({
    ...seed,
    domain: domainName,
    version: seed.version || "1.0.0",
    registryVersion: metricRegistryVersion,
  }));
}

const everyValidatedRound = "validated rounds in which the player participated";
const unresolved = ["unsupported replay layout", "unresolved player or team ownership"];

export const metricRegistry: readonly MetricDefinition[] = Object.freeze([
  ...domain("match", [
    metric("match.rounds_played", "count", "facts", "sum", "Validated rounds played.", everyValidatedRound, [], ["rounds"]),
    metric("match.round_win_rate", "percent", "facts", "weighted-ratio", "Rounds won divided by validated rounds played.", everyValidatedRound, unresolved, ["rounds", "round_results"]),
    metric("match.attack_round_win_rate", "percent", "facts", "weighted-ratio", "Attack rounds won divided by validated attack rounds.", "validated attack rounds", unresolved, ["rounds", "sides"]),
    metric("match.defense_round_win_rate", "percent", "facts", "weighted-ratio", "Defense rounds won divided by validated defense rounds.", "validated defense rounds", unresolved, ["rounds", "sides"]),
    metric("match.kills", "count", "facts", "sum", "Confirmed enemy kills.", everyValidatedRound, unresolved, ["kills"]),
    metric("match.deaths", "count", "facts", "sum", "Confirmed player deaths, with resurrection-aware lifecycle handling.", everyValidatedRound, unresolved, ["kills", "player_lifecycle"]),
    metric("match.assists", "count", "facts", "sum", "Confirmed assists split by damage and supported utility lineage.", everyValidatedRound, unresolved, ["kills", "damage_lineage", "ability_lineage"]),
    metric("match.kd_ratio", "ratio", "facts", "weighted-ratio", "Kills divided by deaths; null when deaths are zero.", "matches with at least one death", ["zero deaths", ...unresolved], ["kills", "deaths"]),
    metric("match.kills_per_round", "ratio", "facts", "per-round", "Kills divided by validated rounds played.", everyValidatedRound, unresolved, ["kills", "rounds"]),
    metric("match.deaths_per_round", "ratio", "facts", "per-round", "Deaths divided by validated rounds played.", everyValidatedRound, unresolved, ["deaths", "rounds"]),
    metric("match.damage_dealt", "count", "facts", "sum", "Confirmed non-overkill enemy damage dealt.", everyValidatedRound, unresolved, ["damage"]),
    metric("match.damage_taken", "count", "facts", "sum", "Confirmed damage received.", everyValidatedRound, unresolved, ["damage"]),
    metric("match.adr", "ratio", "facts", "per-round", "Confirmed enemy damage divided by validated rounds played.", everyValidatedRound, unresolved, ["damage", "rounds"]),
    metric("match.damage_difference_per_round", "ratio", "facts", "per-round", "Damage dealt minus damage taken, divided by validated rounds.", everyValidatedRound, unresolved, ["damage", "rounds"]),
    metric("match.kast", "percent", "facts", "weighted-ratio", "Rounds with a kill, assist, survival, or successfully traded death divided by validated rounds.", everyValidatedRound, unresolved, ["kills", "assists", "survival", "trades", "rounds"]),
    metric("match.survival_rate", "percent", "facts", "weighted-ratio", "Rounds survived divided by validated rounds played.", everyValidatedRound, unresolved, ["player_lifecycle", "rounds"]),
  ]),
  ...domain("combat", [
    metric("combat.shots", "count", "facts", "sum", "Eligible firearm shots fired.", "named equippable firearm shots", ["ability projectiles", "unresolved firing player"], ["shots", "weapon_catalog"]),
    metric("combat.hit_shots", "count", "facts", "sum", "Eligible shots with at least one confirmed enemy hit.", "eligible firearm shots", ["unresolved shot-damage join"], ["shots", "impacts", "damage"]),
    metric("combat.hit_accuracy", "percent", "facts", "weighted-ratio", "Hit-shots divided by eligible shots; pellet accuracy is reported separately.", "eligible single-projectile firearm shots", ["shotgun pellets", "ability projectiles", "unresolved join"], ["shots", "impacts"]),
    metric("combat.pellet_accuracy", "percent", "facts", "weighted-ratio", "Enemy-hit pellets divided by emitted pellets for pellet weapons.", "eligible pellet-weapon shots", ["unresolved pellet impacts"], ["shots", "impacts", "weapon_catalog"]),
    metric("combat.true_headshot_rate", "percent", "facts", "weighted-ratio", "Head hits divided by all confirmed enemy hits.", "confirmed enemy hit events", ["unresolved hit region"], ["damage", "hit_regions"]),
    metric("combat.headshot_kill_rate", "percent", "facts", "weighted-ratio", "Headshot kills divided by confirmed kills.", "confirmed kills", ["unresolved lethal hit region"], ["kills", "hit_regions"]),
    metric("combat.first_bullet_accuracy", "percent", "facts", "weighted-ratio", "Successful first shots divided by eligible weapon-specific firing sequences.", "first shot of validated firearm sequences", ["unresolved sequence", "shotgun pellets"], ["shots", "impacts", "weapon_sequence_rules"]),
    metric("combat.spotted_accuracy", "percent", "visibility", "weighted-ratio", "Hit-shots divided by shots fired during validated enemy-visible windows.", "shots with a visible enemy target", ["prefire", "wall or smoke spam", "unresolved visibility"], ["shots", "impacts", "visibility_windows"]),
    metric("combat.spray_accuracy", "percent", "visibility", "weighted-ratio", "Enemy-hit shots divided by shots in eligible weapon-specific spray sequences.", "validated spray sequences with a visible target", ["tap and burst sequences", "unresolved target"], ["shots", "impacts", "visibility_windows", "weapon_sequence_rules"]),
    metric("combat.wallbang_damage", "count", "facts", "sum", "Confirmed enemy damage through penetrable surfaces.", "wall-penetrating damage events", ["unresolved surface"], ["damage", "impacts"]),
    metric("combat.wallbang_kills", "count", "facts", "sum", "Confirmed lethal enemy damage through penetrable surfaces.", "wall-penetrating lethal damage events", ["unresolved surface"], ["kills", "impacts"]),
    metric("combat.ttd", "milliseconds", "visibility", "merge-distribution", "Median time from first valid visibility to first confirmed damage.", "target-resolved engagements ending in damage", ["prefire", "visibility gap", "unresolved target"], ["visibility_windows", "damage", "engagements"]),
    metric("combat.ttk", "milliseconds", "visibility", "merge-distribution", "Median time from first valid visibility to lethal damage.", "target-resolved engagements ending in a kill", ["prefire", "visibility gap", "unresolved target"], ["visibility_windows", "kills", "engagements"]),
    metric("combat.reaction_time", "milliseconds", "visibility", "merge-distribution", "Median time from first visibility to the first attributable input or aim response.", "eligible target acquisitions", ["already firing", "prefire", "unresolved input response"], ["visibility_windows", "aim_timeline", "shots"]),
    metric("combat.crosshair_placement", "degrees", "visibility", "merge-distribution", "Median angular correction from the aim ray at first visibility to the target hittable volume.", "eligible first-visibility target acquisitions", ["prefire", "unresolved target volume"], ["visibility_windows", "aim_timeline", "player_volumes"]),
    metric("combat.weapon_shots", "count", "facts", "sum", "Eligible firearm shots grouped by real weapon and fire mode.", "named equippable firearm shots", ["ability projectiles", "unknown equippable"], ["shots", "weapon_catalog"]),
    metric("combat.weapon_accuracy", "percent", "facts", "weighted-ratio", "Enemy-hit shots divided by eligible shots for each real weapon and fire mode.", "target-resolved firearm shots", ["ability projectiles", "unresolved shot-impact join"], ["shots", "impacts", "weapon_catalog"]),
    metric("combat.hit_region_distribution", "percent", "facts", "merge-distribution", "Confirmed head, body and leg hits as a weighted distribution of eligible enemy hits.", "confirmed enemy hit events", ["unresolved hit region"], ["damage", "hit_regions"]),
    metric("combat.burst_accuracy", "percent", "visibility", "weighted-ratio", "Enemy-hit shots divided by shots in eligible weapon-specific burst sequences.", "validated burst sequences", ["tap sequences", "spray sequences", "unresolved target"], ["shots", "impacts", "weapon_sequence_rules", "visibility_windows"]),
    metric("combat.prefire_rate", "percent", "visibility", "weighted-ratio", "Eligible engagements whose first shot precedes the first validated enemy-visible sample.", "target-resolved engagement openings", ["visibility coverage gap", "unresolved target"], ["shots", "visibility_windows", "engagements"]),
    metric("combat.aim_correction_time", "milliseconds", "visibility", "merge-distribution", "Time from first enemy visibility to the aim ray entering the target hittable volume.", "eligible first-visibility target acquisitions", ["prefire", "target never acquired", "unresolved target volume"], ["visibility_windows", "aim_timeline", "player_volumes"]),
    metric("combat.spray_transfer_count", "count", "visibility", "sum", "Validated spray sequences that transfer between distinct visible enemy targets.", "spray sequences with at least two target-resolved aim windows", ["unresolved target", "visibility gap"], ["shots", "aim_timeline", "visibility_windows", "weapon_sequence_rules"]),
  ]),
  ...domain("movement", [
    metric("movement.stopped_first_shot_rate", "percent", "facts", "weighted-ratio", "Accurate-movement-state first shots divided by eligible first shots using weapon-specific thresholds.", "eligible firearm first shots with movement state", ["ability movement lock", "unresolved movement sample"], ["shots", "movement", "weapon_accuracy_rules"]),
    metric("movement.counter_strafe_time", "milliseconds", "facts", "merge-distribution", "Time from movement release or reversal to an accurate first shot.", "grounded eligible directional movement transitions", ["crouched", "airborne", "movement ability"], ["movement", "shots", "weapon_accuracy_rules"]),
    metric("movement.air_shot_rate", "percent", "facts", "weighted-ratio", "Airborne eligible firearm shots divided by eligible firearm shots.", "eligible firearm shots with stance state", ["unresolved stance"], ["movement", "shots"]),
    metric("movement.crouch_shot_rate", "percent", "facts", "weighted-ratio", "Crouched eligible firearm shots divided by eligible firearm shots.", "eligible firearm shots with stance state", ["unresolved stance"], ["movement", "shots"]),
    metric("movement.peek_to_first_shot", "milliseconds", "visibility", "merge-distribution", "Time from first exposure during a peek to the player's first eligible shot.", "validated peek engagements", ["stationary first visibility", "unresolved geometry"], ["movement", "visibility_windows", "shots", "map_geometry"]),
    metric("movement.moving_shot_rate", "percent", "facts", "weighted-ratio", "Eligible firearm shots above the weapon-specific accurate-movement threshold divided by eligible shots.", "eligible firearm shots with a validated movement sample", ["airborne shots", "movement ability", "unresolved weapon threshold"], ["movement", "shots", "weapon_accuracy_rules"]),
    metric("movement.shot_velocity", "count", "facts", "merge-distribution", "Player world-space velocity at each eligible firearm shot.", "eligible firearm shots with a recent movement sample", ["stale movement sample", "teleport discontinuity"], ["movement", "shots"]),
    metric("movement.deadzone_violation_rate", "percent", "facts", "weighted-ratio", "First shots fired after movement input but before entering the weapon-specific accurate deadzone divided by eligible transitions.", "grounded movement-to-shot transitions", ["crouched", "airborne", "movement ability"], ["movement", "shots", "weapon_accuracy_rules"]),
    metric("movement.accuracy_by_state", "percent", "facts", "merge-distribution", "Hit-shot rate split by stopped, moving, crouched and airborne state.", "eligible target-resolved firearm shots with stance state", ["unresolved stance", "unresolved impact join"], ["movement", "shots", "impacts"]),
    metric("movement.peek_distance", "count", "spatial", "merge-distribution", "World-space distance traveled from cover break to the first shot or retreat in a validated peek.", "validated cover-to-exposure transitions", ["unresolved cover edge", "teleport discontinuity"], ["movement", "visibility_windows", "map_geometry"]),
    metric("movement.crouch_commit_time", "milliseconds", "facts", "merge-distribution", "Time from engagement start to the first crouched sample for engagements containing a crouch.", "validated engagements with crouch state", ["crouch before engagement", "unresolved stance"], ["movement", "engagements"]),
    metric("movement.repeek_rate", "percent", "spatial", "weighted-ratio", "Repeated exposures through the same validated angle within an engagement divided by eligible angle exits.", "engagements with a validated angle exit", ["unresolved geometry", "rotation to a different angle"], ["movement", "visibility_windows", "map_geometry", "engagements"]),
  ]),
  ...domain("duels", [
    metric("duels.opening_opportunities", "count", "facts", "sum", "Rounds in which the player participates in the first opposing-player kill event.", everyValidatedRound, unresolved, ["rounds", "kills", "teams"]),
    metric("duels.opening_success_rate", "percent", "facts", "weighted-ratio", "Opening duel wins divided by opening duel opportunities.", "validated opening duel opportunities", unresolved, ["rounds", "kills", "teams"]),
    metric("duels.trade_opportunities", "count", "visibility", "sum", "Teammate deaths the player could plausibly trade under the versioned time, path, visibility and alive-state model.", "validated teammate deaths", ["no feasible trade path", ...unresolved], ["kills", "visibility_windows", "map_geometry", "movement"]),
    metric("duels.trade_attempt_rate", "percent", "visibility", "weighted-ratio", "Trade attempts divided by eligible trade opportunities.", "eligible trade opportunities", unresolved, ["trade_opportunities", "shots", "damage"]),
    metric("duels.trade_success_rate", "percent", "visibility", "weighted-ratio", "Successful trades divided by eligible trade opportunities.", "eligible trade opportunities", unresolved, ["trade_opportunities", "kills"]),
    metric("duels.death_traded_rate", "percent", "visibility", "weighted-ratio", "Deaths successfully traded by a teammate divided by deaths with at least one trade opportunity.", "deaths with a teammate trade opportunity", unresolved, ["trade_opportunities", "kills"]),
    metric("duels.isolated_deaths", "count", "visibility", "sum", "Deaths with no teammate able to trade under the explicit opportunity model.", "validated deaths", unresolved, ["kills", "trade_opportunities"]),
    metric("duels.opening_kills", "count", "facts", "sum", "Confirmed kills that are the first opposing-player kill of a round.", "validated round-opening kill events", unresolved, ["rounds", "kills", "teams"]),
    metric("duels.opening_deaths", "count", "facts", "sum", "Confirmed deaths that are the first opposing-player kill of a round.", "validated round-opening kill events", unresolved, ["rounds", "kills", "teams"]),
    metric("duels.kills_traded_rate", "percent", "visibility", "weighted-ratio", "Kills followed by an eligible teammate death trade divided by kills that create a trade opportunity.", "kills creating a validated opponent trade opportunity", unresolved, ["kills", "trade_opportunities", "visibility_windows"]),
    metric("duels.assisted_engagement_rate", "percent", "visibility", "weighted-ratio", "Target-resolved engagements with teammate damage or supported utility assistance divided by eligible engagements.", "validated target-resolved engagements", ["unresolved assistance lineage", ...unresolved], ["engagements", "damage_lineage", "ability_lineage"]),
    metric("duels.crossfire_conversion_rate", "percent", "visibility", "weighted-ratio", "Crossfire opportunities converted to damage or a kill divided by validated crossfire opportunities.", "two-teammate visibility windows on the same enemy", ["unresolved line of sight", ...unresolved], ["visibility_windows", "map_geometry", "damage", "kills"]),
    metric("duels.teammate_spacing", "count", "spatial", "merge-distribution", "World-space distance to the nearest alive teammate during eligible engagement openings.", "validated engagement openings", ["incomplete teammate movement state"], ["movement", "engagements", "teams"]),
  ]),
  ...domain("round-impact", [
    metric("round.multikill_rounds", "count", "facts", "sum", "Rounds with at least two confirmed kills, retaining the exact kill count distribution.", everyValidatedRound, unresolved, ["rounds", "kills"]),
    metric("round.clutch_opportunities", "count", "facts", "sum", "Times the player becomes last alive against one or more opponents.", "validated alive-state transitions", unresolved, ["rounds", "player_lifecycle", "teams"]),
    metric("round.clutch_success_rate", "percent", "facts", "weighted-ratio", "Clutch wins divided by validated clutch opportunities, split by opponent count.", "validated clutch opportunities", unresolved, ["clutch_opportunities", "round_results"]),
    metric("round.plants", "count", "facts", "sum", "Confirmed completed spike plants.", "validated spike lifecycle", ["cancelled plants", ...unresolved], ["spike_events"]),
    metric("round.defuses", "count", "facts", "sum", "Confirmed completed spike defuses.", "validated spike lifecycle", ["cancelled defuses", ...unresolved], ["spike_events"]),
    metric("round.postplant_win_rate", "percent", "facts", "weighted-ratio", "Post-plant rounds won divided by post-plant rounds participated in.", "rounds reaching a confirmed completed plant", unresolved, ["spike_events", "round_results"]),
    metric("round.retake_success_rate", "percent", "spatial", "weighted-ratio", "Defense post-plant retakes won divided by validated retake opportunities.", "defense rounds reaching a confirmed enemy plant", unresolved, ["spike_events", "round_results", "player_lifecycle"]),
    metric("round.event_wpa", "probability", "wpa", "never", "Attributed change in calibrated round win probability for isolated normalized transitions.", "events supported by the released RWP model", ["unsupported or low-confidence state"], ["rwp_model", "event_attribution"]),
    metric("round.match_wpa", "probability", "wpa", "never", "Attributed change in calibrated match win probability for isolated normalized transitions.", "events supported by the released MWP model", ["unsupported or low-confidence state"], ["mwp_model", "event_attribution"]),
    metric("round.aces", "count", "facts", "sum", "Rounds with five confirmed enemy kills by the player, with resurrection-aware enemy lifecycle handling.", everyValidatedRound, unresolved, ["rounds", "kills", "player_lifecycle"]),
    metric("round.first_damage_rate", "percent", "facts", "weighted-ratio", "Rounds in which the player deals the first confirmed enemy damage divided by rounds participated in.", everyValidatedRound, unresolved, ["rounds", "damage", "teams"]),
    metric("round.last_alive_rounds", "count", "facts", "sum", "Rounds in which the player becomes the last alive member of their team.", everyValidatedRound, unresolved, ["rounds", "player_lifecycle", "teams"]),
    metric("round.save_success_rate", "percent", "facts", "weighted-ratio", "Declared or inferred save attempts that preserve eligible loadout value into the next round.", "validated save opportunities", ["match-ending round", "unresolved inventory"], ["rounds", "inventory", "economy_events", "movement"]),
    metric("round.spike_action_time", "milliseconds", "facts", "merge-distribution", "Time spent in validated plant, defuse, tap and stick action windows.", "supported spike action lifecycles", ["cancel reason unresolved"], ["spike_events", "rounds"]),
    metric("round.best_round_score", "probability", "wpa", "never", "Largest positive validated round contribution under the released impact model.", "matches with released round contribution", ["impact model unavailable"], ["rwp_model", "event_attribution", "rounds"]),
    metric("round.worst_round_score", "probability", "wpa", "never", "Largest negative validated round contribution under the released impact model.", "matches with released round contribution", ["impact model unavailable"], ["rwp_model", "event_attribution", "rounds"]),
  ]),
  ...domain("economy", [
    metric("economy.credits_spent", "credits", "facts", "sum", "Confirmed credits spent on weapons, armor and abilities.", everyValidatedRound, unresolved, ["economy_events", "inventory"]),
    metric("economy.effective_loadout_value", "credits", "facts", "per-round", "Round-start value of carried and purchased usable resources.", "validated round-start inventory", unresolved, ["economy_events", "inventory", "item_catalog"]),
    metric("economy.damage_per_1000_credits", "ratio", "facts", "weighted-ratio", "Confirmed enemy damage per 1,000 credits of effective resources.", "rounds with positive effective resource value", ["zero loadout value", ...unresolved], ["damage", "effective_loadout_value"]),
    metric("economy.unused_purchased_utility", "credits", "abilities", "sum", "Purchase value of supported unused ability charges lost on death or match end.", "deaths or match end with validated purchased charges", unresolved, ["ability_lifecycle", "economy_events"]),
    metric("economy.saved_value", "credits", "facts", "sum", "Validated weapon, armor and ability value preserved into the next round.", "rounds survived with validated cross-round inventory", unresolved, ["inventory", "rounds"]),
    metric("economy.team_buy_type", "count", "facts", "sum", "Round counts by versioned eco, force, half, full, bonus and anti-eco team classification.", "rounds with complete five-player loadouts", ["incomplete team inventory"], ["economy_events", "inventory", "buy_rules"]),
    metric("economy.buy_efficiency", "ratio", "facts", "weighted-ratio", "Confirmed enemy damage and objective contribution per 1,000 credits spent under the versioned economy model.", "rounds with positive confirmed spend", ["unresolved spend", ...unresolved], ["economy_events", "damage", "spike_events", "buy_rules"]),
    metric("economy.invalid_buy_rounds", "count", "facts", "sum", "Rounds whose purchased loadout violates a reviewed team-economy coordination rule.", "rounds with complete team economy and inventory", ["incomplete team inventory", "unreleased buy rule"], ["economy_events", "inventory", "buy_rules", "teams"]),
    metric("economy.dropped_value", "credits", "facts", "sum", "Validated purchased equipment value transferred to teammates before round start.", "round-start inventory transfers", ["unresolved ownership transfer"], ["economy_events", "inventory", "item_catalog"]),
    metric("economy.anti_eco_conversion_rate", "percent", "facts", "weighted-ratio", "Rounds won against a materially lower-valued enemy buy divided by validated anti-eco rounds.", "rounds classified as anti-eco", ["incomplete enemy inventory"], ["economy_events", "inventory", "buy_rules", "round_results"]),
  ]),
  ...domain("abilities", [
    metric("abilities.casts", "count", "abilities", "sum", "Validated ability activations by real agent and ability name.", "supported per-agent ability lifecycles", ["generic actor without ownership"], ["ability_lifecycle", "agent_catalog"]),
    metric("abilities.use_rate", "percent", "abilities", "weighted-ratio", "Validated casts divided by charges available or acquired.", "supported ability charges", ["passive abilities", "unresolved charge state"], ["ability_lifecycle"]),
    metric("abilities.enemy_effect_seconds", "seconds", "abilities", "sum", "Total non-overlapping validated enemy status-effect duration attributed to the player.", "supported status effects on enemies", ["overlapping duplicate attribution", "unresolved owner"], ["status_effects", "ability_lifecycle"]),
    metric("abilities.teammate_effect_seconds", "seconds", "abilities", "sum", "Total validated harmful friendly status-effect duration attributed to the player.", "supported harmful friendly effects", ["non-harmful friendly effects"], ["status_effects", "ability_lifecycle"]),
    metric("abilities.damage", "count", "abilities", "sum", "Confirmed enemy damage caused by supported abilities.", "supported damaging abilities", unresolved, ["damage", "ability_lifecycle"]),
    metric("abilities.assisted_kills", "count", "abilities", "sum", "Kills whose validated flash, reveal, control, smoke or sustain lineage credits the player.", "supported ability assist lineage", unresolved, ["kills", "status_effects", "ability_lifecycle"]),
    metric("abilities.ultimate_hold_time", "seconds", "abilities", "merge-distribution", "Time an ultimate remained ready before use or match end.", "round time with a validated ready ultimate", ["ultimate never became ready", "unresolved point state"], ["ability_lifecycle", "rounds"]),
    metric("abilities.ultimate_round_win_rate", "percent", "abilities", "weighted-ratio", "Rounds won divided by rounds with a validated ultimate cast.", "rounds with a supported ultimate activation", unresolved, ["ability_lifecycle", "round_results"]),
    metric("abilities.enemies_affected_per_cast", "ratio", "abilities", "weighted-ratio", "Unique validated enemy targets affected divided by supported ability casts.", "supported targeted or area-effect abilities", ["passive abilities", "unresolved target ownership"], ["ability_lifecycle", "status_effects"]),
    metric("abilities.friendly_effect_seconds", "seconds", "abilities", "sum", "Total validated beneficial friendly status-effect duration attributed to the player.", "supported beneficial friendly effects", ["overlapping duplicate attribution"], ["status_effects", "ability_lifecycle"]),
    metric("abilities.flash_assists", "count", "abilities", "sum", "Confirmed kills assisted by a validated blind window owned by the player.", "supported blind effects followed by a teammate kill", ["blind ended before engagement", "unresolved owner"], ["status_effects", "kills", "ability_lifecycle"]),
    metric("abilities.reveal_assists", "count", "abilities", "sum", "Confirmed kills assisted by a validated reveal or detection window owned by the player.", "supported information effects followed by a teammate kill", ["information expired", "unresolved owner"], ["status_effects", "kills", "ability_lifecycle"]),
    metric("abilities.smoke_active_time", "seconds", "abilities", "sum", "Validated active time of player-owned vision-blocking volumes.", "supported smoke and vision-blocking objects", ["unresolved object owner", "unsupported dynamic volume"], ["ability_lifecycle", "map_geometry", "visibility_windows"]),
    metric("abilities.self_or_team_flash_rate", "percent", "abilities", "weighted-ratio", "Blind casts affecting the player or a teammate divided by supported blind casts.", "supported blind activations", ["unresolved target team"], ["status_effects", "ability_lifecycle", "teams"]),
    metric("abilities.unused_charges", "count", "abilities", "sum", "Purchased or acquired supported ability charges remaining at death or match end.", "validated ability charge lifecycles", ["regenerating or passive abilities"], ["ability_lifecycle", "economy_events", "player_lifecycle"]),
  ]),
  ...domain("spatial", [
    metric("spatial.distance_travelled", "count", "spatial", "sum", "Validated world-space path length, excluding teleport discontinuities.", "validated movement segments", ["packet gap", "teleport discontinuity"], ["movement", "map_transforms"]),
    metric("spatial.rotation_time", "milliseconds", "spatial", "merge-distribution", "Time from a validated rotation trigger/checkpoint to arrival in the destination region.", "validated region-to-region rotations", ["unresolved trigger", "incomplete path"], ["movement", "map_regions", "rounds"]),
    metric("spatial.time_isolated", "seconds", "spatial", "sum", "Time alive without a feasible teammate trade relationship under the spatial opportunity model.", "alive movement windows", ["incomplete teammate state"], ["movement", "visibility_windows", "map_geometry"]),
    metric("spatial.zone_damage_difference", "count", "spatial", "sum", "Enemy damage dealt minus damage taken while occupying each validated named region.", "damage events with validated map region", ["unknown region"], ["damage", "map_regions"]),
    metric("spatial.site_entry_time", "milliseconds", "spatial", "merge-distribution", "Time from round start or execute trigger to first validated attacker entry into a site region.", "attack rounds with a validated site entry", ["site region unavailable", "execute trigger unresolved"], ["movement", "map_regions", "rounds"]),
    metric("spatial.site_hold_time", "seconds", "spatial", "sum", "Time alive while occupying or contesting a validated site region before loss, rotation or round end.", "validated site-control windows", ["site region unavailable"], ["movement", "map_regions", "player_lifecycle", "rounds"]),
    metric("spatial.rotation_count", "count", "spatial", "sum", "Validated transitions between strategic map regions classified as rotations.", "complete region-to-region movement transitions", ["teleport discontinuity", "unknown region"], ["movement", "map_regions", "rounds"]),
    metric("spatial.first_contact_position", "count", "spatial", "merge-distribution", "World-space and named-region position at each validated first opposing-player contact.", "rounds with a validated first contact", ["visibility unavailable", "unknown region"], ["movement", "visibility_windows", "map_regions", "rounds"]),
    metric("spatial.postplant_setup_time", "milliseconds", "spatial", "merge-distribution", "Time from completed plant to arrival in the player's first stable post-plant region.", "post-plant rounds with validated movement", ["plant unresolved", "region unavailable"], ["spike_events", "movement", "map_regions"]),
  ]),
  ...domain("coaching", [
    metric("coach.decision_regret", "probability", "wpa", "never", "Difference between the best feasible player-observable action value and the actual action value.", "released counterfactual decision checkpoints", ["hidden-information alternative", "low-confidence state", "unsupported action family"], ["counterfactual_model", "player_observable_state"]),
    metric("coach.factual_mistakes", "count", "wpa", "never", "Reviewed deterministic mistakes whose complete rule inputs and evidence are available.", "released factual coaching rules", ["missing rule input", "ambiguous evidence"], ["coaching_rules", "evidence"]),
    metric("coach.correctable_rounds", "count", "wpa", "never", "Rounds containing at least one released, sufficiently confident coaching artifact with a feasible next-match cue.", "rounds with released factual or counterfactual coaching artifacts", ["low confidence", "unsupported action family"], ["coaching_rules", "counterfactual_model", "rounds"]),
    metric("coach.estimated_rounds_recoverable", "count", "wpa", "never", "Estimated match rounds recoverable if supported repeated mistakes are converted at the calibrated intervention rate.", "released calibrated coaching model", ["insufficient samples", "unreleased calibration"], ["counterfactual_model", "calibration", "coaching_rules"]),
  ]),
]);

function metric(
  id: string,
  unit: MetricDefinition["unit"],
  releaseGate: MetricDefinition["releaseGate"],
  aggregation: MetricDefinition["aggregation"],
  definition: string,
  eligibility: string,
  exclusions: string[],
  dependencies: string[],
): MetricSeed {
  return { id, unit, releaseGate, aggregation, definition, eligibility, exclusions, dependencies };
}

export function metricDefinition(id: string): MetricDefinition | null {
  return metricRegistry.find((definition) => definition.id === id) || null;
}

export function validateMetricRegistry(): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const definition of metricRegistry) {
    if (ids.has(definition.id)) errors.push(`Duplicate metric id: ${definition.id}`);
    ids.add(definition.id);
    if (!/^([a-z]+[a-z-]*)(\.[a-z0-9_]+)+$/.test(definition.id)) {
      errors.push(`Invalid metric id: ${definition.id}`);
    }
    if (!definition.definition.endsWith(".")) errors.push(`Definition must end with a period: ${definition.id}`);
    if (!definition.dependencies.length) errors.push(`Metric has no dependencies: ${definition.id}`);
  }
  return errors;
}
