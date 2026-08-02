import { createReadStream } from "node:fs";
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";

const BOMB_GAME_STATE = "/Game/GameModes/Bomb/BombGameState.BombGameState_C";
const BOMB_PLAYER_STATE = "/Game/GameModes/Bomb/BombPlayerState.BombPlayerState_C";

export const compactMetricDefinitions = Object.freeze([
  {
    id: "combat.shots",
    version: "1.0.0",
    registryVersion: "carried.metrics.v1",
    domain: "combat",
    unit: "count",
    releaseGate: "facts",
    aggregation: "sum",
    definition: "Eligible firearm shots emitted by the supported replay parser.",
  },
  {
    id: "movement.stopped_first_shot_rate",
    version: "1.0.0",
    registryVersion: "carried.metrics.v1",
    domain: "movement",
    unit: "percent",
    releaseGate: "facts",
    aggregation: "weighted-ratio",
    definition: "Replay shots at or below the beta velocity threshold divided by shots with an eligible movement sample.",
  },
]);

export class ReplayExportContractError extends Error {
  constructor(code, message, terminalState = "unsupported") {
    super(message);
    this.name = "ReplayExportContractError";
    this.code = code;
    this.terminalState = terminalState;
  }
}

export async function compactReplayExport(outputDirectory, options = {}) {
  const stoppedVelocityThreshold = positiveNumber(options.stoppedVelocityThreshold, 30);
  const manifestPath = join(outputDirectory, "manifest.json");
  const eventsPath = join(outputDirectory, "events.ndjson");
  const movementPath = join(outputDirectory, "movement.ndjson");
  await Promise.all([access(manifestPath), access(eventsPath), access(movementPath)]);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const movement = await movementIndex(movementPath);
  const playerStateUpdates = new Map();
  const matchIds = new Set();
  const shots = [];
  let eventCount = 0;
  let shotCount = 0;

  for await (const event of ndjson(eventsPath)) {
    eventCount++;
    if (event?.type === "export_group_received") {
      collectIdentityEvent(event, playerStateUpdates, matchIds);
      continue;
    }
    if (event?.type !== "valorant_shot_received") continue;
    shotCount++;
    shots.push({
      timeMs: Number(event.time_ms || 0),
      playerStateId: netGuid(event.shot?.firing_player_state ?? event.firing_player_state),
      actorId: netGuid(event.actor_net_guid ?? event.object_net_guid),
      weapon: event.shot?.equippable?.name || null,
      fireMode: event.shot?.fire_mode || null,
    });
  }

  if (matchIds.size === 0) {
    throw new ReplayExportContractError(
      "replay_match_id_missing",
      "The supported parser export did not contain an authoritative VALORANT MatchID.",
    );
  }
  if (matchIds.size > 1) {
    throw new ReplayExportContractError(
      "replay_match_id_conflict",
      "The replay export contained conflicting VALORANT MatchIDs.",
      "quarantined",
    );
  }

  const matchId = [...matchIds][0];
  const identity = playerSubjectMappings(playerStateUpdates);
  const movementBySubject = subjectMovement(movement.byCharacter, identity.characterToSubject);
  const subjects = subjectRows(identity.subjects, movementBySubject, identity.characterToSubject);
  for (const shot of shots) {
    const resolvedSubject = identity.playerStateToSubject.get(shot.playerStateId)
      || identity.characterToSubject.get(shot.actorId)
      || null;
    const key = resolvedSubject || `actor:${shot.playerStateId || shot.actorId || "unknown"}`;
    const actor = ensureSubjectRow(subjects, key, Boolean(resolvedSubject));
    if (shot.playerStateId) actor.actorIds.add(shot.playerStateId);
    if (shot.actorId) actor.actorIds.add(shot.actorId);
    actor.shots++;
    const sample = lastAtOrBefore(movementBySubject.get(resolvedSubject) || [], shot.timeMs);
    if (!sample || shot.timeMs - sample.timeMs > 500 || !Number.isFinite(sample.speed)) continue;
    actor.movementEligibleShots++;
    if (sample.speed <= stoppedVelocityThreshold) actor.stoppedShots++;
    if (actor.shotEvidence.length < 500) {
      actor.shotEvidence.push({
        timeMs: shot.timeMs,
        speed: round(sample.speed, 2),
        stoppedUnderProxyThreshold: sample.speed <= stoppedVelocityThreshold,
        weapon: shot.weapon,
        fireMode: shot.fireMode,
      });
    }
  }
  const players = [...subjects.values()].map((actor, index) => ({
    subject: actor.subject,
    agentDisplayName: null,
    summary: {
      actorNetGuids: [...actor.actorIds],
      movementSamples: actor.movementSamples,
    },
    metrics: {
      "combat.shots": metric(
        "combat.shots",
        actor.identityResolved ? "exact" : "unavailable",
        actor.identityResolved ? actor.shots : null,
        actor.shots,
        actor.identityResolved && actor.shots ? 1 : 0,
        actor.identityResolved ? null : "unresolved_firing_player",
        actor.identityResolved ? null : "The firing actor could not be joined to a replay player subject.",
        actor.identityResolved ? actor.shots : null,
        null,
      ),
      "movement.stopped_first_shot_rate": actor.identityResolved && actor.movementEligibleShots
        ? metric(
            "movement.stopped_first_shot_rate",
            "proxy",
            round((actor.stoppedShots / actor.movementEligibleShots) * 100, 1),
            actor.movementEligibleShots,
            actor.shots ? actor.movementEligibleShots / actor.shots : 0,
            "generic_velocity_threshold",
            `Uses a temporary ${stoppedVelocityThreshold} units/s threshold until weapon-specific VALORANT accuracy rules are validated.`,
            actor.stoppedShots,
            actor.movementEligibleShots,
          )
        : metric(
            "movement.stopped_first_shot_rate",
            "unavailable",
            null,
            0,
            0,
            actor.identityResolved ? "movement_shot_join_missing" : "unresolved_firing_player",
            actor.identityResolved
              ? "No recent movement sample could be joined to an eligible shot."
              : "The firing actor could not be joined to a replay player subject.",
            null,
            null,
          ),
    },
    evidence: { shots: actor.shotEvidence },
    availability: {
      identity: actor.identityResolved ? "replay-subject" : "unresolved",
      gameState: "partial",
      worldState: "unavailable",
    },
    matchAlias: `Replay player ${index + 1}`,
  }));

  return {
    schemaVersion: "carried.replay.v1",
    generatedAt: new Date().toISOString(),
    source: {
      sha256: manifest.source_sha256,
      sizeBytes: manifest.source_size_bytes,
      replayBuild: manifest.replay_build || null,
      replayVersion: manifest.replay_version || null,
      parserVersion: manifest.parser_version || null,
      parserExportSchema: manifest.schema_version || null,
      recordedAt: manifest.replay_recorded_at || null,
      durationMs: manifest.duration_ms || null,
      matchId,
    },
    capabilities: {
      identity: capability(
        players.some((player) => player.availability.identity === "replay-subject") ? "partial" : "unavailable",
        players.length
          ? players.filter((player) => player.availability.identity === "replay-subject").length / players.length
          : 0,
        "Replay subjects are joined to character actors; public identity still requires Henrik roster validation.",
      ),
      movement: capability(movement.count ? "partial" : "unavailable", movement.count ? 1 : 0, "Latest decoded movement updates only."),
      gunplay: capability(shotCount ? "partial" : "unavailable", shotCount ? 1 : 0, "Shot emission is decoded; impacts and hit joins remain incomplete."),
      gameState: capability("partial", 1, "The authoritative MatchID is decoded; complete round state remains unavailable."),
      worldState: capability("unavailable", 0, "The upstream parser does not decode complete world state or map transforms."),
    },
    match: { id: matchId },
    players,
    extraction: { eventCount, shotCount, movementCount: movement.count, stoppedVelocityThreshold },
    limitations: [
      ...(Array.isArray(manifest.limitations) ? manifest.limitations : []),
      "Replay subjects are published only after validation against the Henrik roster for this MatchID.",
      "Stopped-shot rate is a visible proxy, not a VALORANT weapon-specific accuracy verdict.",
      "Crosshair placement, visibility, economy, abilities, full round state, WPA and coaching remain unavailable.",
    ],
  };
}

function collectIdentityEvent(event, playerStateUpdates, matchIds) {
  const path = String(event.export_group_path || event.class_path || "");
  const payload = objectValue(event.payload);
  if (path === BOMB_GAME_STATE) {
    const matchId = uuid(payload.match_id ?? payload.matchID ?? payload.MatchID);
    if (matchId) matchIds.add(matchId);
    return;
  }
  if (path !== BOMB_PLAYER_STATE) return;
  const playerStateId = netGuid(event.actor_net_guid ?? event.object_net_guid);
  if (!playerStateId) return;
  const existing = playerStateUpdates.get(playerStateId) || {};
  playerStateUpdates.set(playerStateId, { ...existing, ...payload });
}

function playerSubjectMappings(playerStateUpdates) {
  const playerStateToSubject = new Map();
  const characterToSubject = new Map();
  const subjects = new Set();
  for (const [playerStateId, state] of playerStateUpdates) {
    const subject = uuid(state.Subject ?? state.subject);
    if (!subject) continue;
    subjects.add(subject);
    playerStateToSubject.set(playerStateId, subject);
    for (const value of [
      state.SpawnedCharacter, state.PossessedCharacter,
      state.spawned_character, state.possessed_character,
    ]) {
      const character = netGuid(value);
      if (character) characterToSubject.set(character, subject);
    }
  }
  return { playerStateToSubject, characterToSubject, subjects };
}

function subjectMovement(movementByCharacter, characterToSubject) {
  const result = new Map();
  for (const [characterId, samples] of movementByCharacter) {
    const subject = characterToSubject.get(characterId);
    if (!subject) continue;
    const combined = result.get(subject) || [];
    for (const sample of samples) combined.push(sample);
    result.set(subject, combined);
  }
  for (const samples of result.values()) samples.sort((left, right) => left.timeMs - right.timeMs);
  return result;
}

function subjectRows(resolvedSubjects, movementBySubject, characterToSubject) {
  const subjects = new Map();
  for (const subject of resolvedSubjects) ensureSubjectRow(subjects, subject, true);
  for (const [characterId, subject] of characterToSubject) ensureSubjectRow(subjects, subject, true).actorIds.add(characterId);
  for (const [subject, samples] of movementBySubject) ensureSubjectRow(subjects, subject, true).movementSamples = samples.length;
  return subjects;
}

async function movementIndex(path) {
  const byCharacter = new Map();
  let count = 0;
  for await (const event of ndjson(path)) {
    count++;
    const characterId = netGuid(event.shooter_character_net_guid ?? event.actor_net_guid ?? event.object_net_guid);
    if (!characterId) continue;
    const position = event.position && typeof event.position === "object" ? event.position : null;
    const velocity = event.velocity && typeof event.velocity === "object" ? event.velocity : null;
    const timeMs = Number(event.time_ms || 0);
    const samples = byCharacter.get(characterId) || [];
    const previous = samples[samples.length - 1];
    let speed = vectorMagnitude(velocity);
    if (!Number.isFinite(speed) && previous && position && timeMs > previous.timeMs) {
      speed = distance(position, previous.position) / ((timeMs - previous.timeMs) / 1000);
    }
    samples.push({ timeMs, position, speed });
    byCharacter.set(characterId, samples);
  }
  return { byCharacter, count };
}

async function* ndjson(path) {
  const lines = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.trim()) continue;
    try { yield JSON.parse(line); } catch { /* The manifest count exposes malformed export rows. */ }
  }
}

function lastAtOrBefore(samples, timeMs) {
  let low = 0;
  let high = samples.length - 1;
  let match = null;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (samples[middle].timeMs <= timeMs) {
      match = samples[middle];
      low = middle + 1;
    } else high = middle - 1;
  }
  return match;
}

function ensureSubjectRow(subjects, subject, identityResolved) {
  if (!subjects.has(subject)) {
    subjects.set(subject, {
      subject,
      identityResolved,
      actorIds: new Set(),
      movementSamples: 0,
      shots: 0,
      movementEligibleShots: 0,
      stoppedShots: 0,
      shotEvidence: [],
    });
  }
  return subjects.get(subject);
}

function metric(metricId, status, value, sampleSize, coverage, reasonCode, reason, numerator, denominator) {
  return {
    metricId,
    definitionVersion: "1.0.0",
    status,
    value,
    numerator,
    denominator,
    sampleSize,
    coverage: round(coverage, 4),
    confidence: null,
    reasonCode,
    reason,
    evidenceIds: [],
  };
}

function capability(status, coverage, reason) { return { status, coverage, reason }; }
function objectValue(value) { return value && typeof value === "object" && !Array.isArray(value) ? value : {}; }
function netGuid(value) {
  const normalized = typeof value === "object" && value ? value.value ?? value.net_guid ?? value.netGuid : value;
  const rendered = String(normalized ?? "").trim();
  return /^\d+$/.test(rendered) && rendered !== "0" ? rendered : null;
}
function uuid(value) {
  const rendered = typeof value === "string" ? value.trim().toLowerCase() : "";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(rendered) ? rendered : null;
}
function vectorMagnitude(value) { return value ? Math.hypot(Number(value.x || 0), Number(value.y || 0), Number(value.z || 0)) : Number.NaN; }
function distance(a, b) { return a && b ? Math.hypot(Number(a.x || 0) - Number(b.x || 0), Number(a.y || 0) - Number(b.y || 0), Number(a.z || 0) - Number(b.z || 0)) : Number.NaN; }
function positiveNumber(value, fallback) { const number = Number(value); return Number.isFinite(number) && number > 0 ? number : fallback; }
function round(value, digits) { const scale = 10 ** digits; return Math.round(value * scale) / scale; }
