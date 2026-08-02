import { createReadStream } from "node:fs";
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";

export async function compactReplayExport(outputDirectory, options = {}) {
  const stoppedVelocityThreshold = positiveNumber(options.stoppedVelocityThreshold, 30);
  const manifestPath = join(outputDirectory, "manifest.json");
  const eventsPath = join(outputDirectory, "events.ndjson");
  const movementPath = join(outputDirectory, "movement.ndjson");
  await Promise.all([access(manifestPath), access(eventsPath), access(movementPath)]);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const movement = await movementIndex(movementPath);
  const actors = new Map();
  let eventCount = 0;
  let shotCount = 0;

  for await (const event of ndjson(eventsPath)) {
    eventCount++;
    if (event?.type !== "valorant_shot_received") continue;
    shotCount++;
    const actorId = String(event.actor_net_guid ?? event.object_net_guid ?? "unknown");
    const actor = actorRow(actors, actorId);
    actor.shots++;
    const sample = lastAtOrBefore(movement.byActor.get(actorId) || [], Number(event.time_ms || 0));
    if (sample && Number(event.time_ms || 0) - sample.timeMs <= 500 && Number.isFinite(sample.speed)) {
      actor.movementEligibleShots++;
      if (sample.speed <= stoppedVelocityThreshold) actor.stoppedShots++;
      if (actor.shotEvidence.length < 500) {
        actor.shotEvidence.push({
          timeMs: Number(event.time_ms || 0),
          speed: round(sample.speed, 2),
          stoppedUnderProxyThreshold: sample.speed <= stoppedVelocityThreshold,
          weapon: event.shot?.equippable?.name || null,
          fireMode: event.shot?.fire_mode || null,
        });
      }
    }
  }

  for (const actorId of movement.byActor.keys()) actorRow(actors, actorId);
  const players = [...actors.values()].map((actor, index) => ({
    subject: `actor:${actor.id}`,
    agentDisplayName: null,
    summary: { actorNetGuid: actor.id, movementSamples: movement.byActor.get(actor.id)?.length || 0 },
    metrics: {
      "combat.shots": metric("combat.shots", "exact", actor.shots, actor.shots, actor.shots ? 1 : 0, null, null),
      "movement.stopped_first_shot_rate": actor.movementEligibleShots
        ? metric(
            "movement.stopped_first_shot_rate",
            "proxy",
            round((actor.stoppedShots / actor.movementEligibleShots) * 100, 1),
            actor.movementEligibleShots,
            actor.shots ? actor.movementEligibleShots / actor.shots : 0,
            "generic_velocity_threshold",
            `Uses a temporary ${stoppedVelocityThreshold} units/s threshold until weapon-specific VALORANT accuracy rules and player identity joins are validated.`,
          )
        : metric("movement.stopped_first_shot_rate", "unavailable", null, 0, 0, "movement_shot_join_missing", "No recent movement sample could be joined to an eligible shot."),
    },
    evidence: { shots: actor.shotEvidence },
    availability: { identity: "unresolved", gameState: "unavailable", worldState: "unavailable" },
    matchAlias: `Replay actor ${index + 1}`,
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
      durationMs: manifest.duration_ms || null,
    },
    capabilities: {
      movement: capability(movement.count ? "partial" : "unavailable", movement.count ? 1 : 0, "Latest decoded movement updates only."),
      gunplay: capability(shotCount ? "partial" : "unavailable", shotCount ? 1 : 0, "Shot emission is decoded; impacts, hit joins and authoritative player identity remain incomplete."),
      gameState: capability("unavailable", 0, "The upstream parser does not decode authoritative game state."),
      worldState: capability("unavailable", 0, "The upstream parser does not decode complete world state or map transforms."),
    },
    match: {},
    players,
    extraction: { eventCount, shotCount, movementCount: movement.count, stoppedVelocityThreshold },
    limitations: [
      ...(Array.isArray(manifest.limitations) ? manifest.limitations : []),
      "Actor identities are unresolved until authoritative replay or roster joins are available.",
      "Stopped-shot rate is a visible proxy, not a VALORANT weapon-specific accuracy verdict.",
      "Crosshair placement, visibility, round state, economy, abilities and map reconstruction remain unavailable.",
    ],
  };
}

async function movementIndex(path) {
  const byActor = new Map();
  let count = 0;
  for await (const event of ndjson(path)) {
    count++;
    const actorId = String(event.actor_net_guid ?? event.object_net_guid ?? "unknown");
    const position = event.position && typeof event.position === "object" ? event.position : null;
    const velocity = event.velocity && typeof event.velocity === "object" ? event.velocity : null;
    const timeMs = Number(event.time_ms || 0);
    const samples = byActor.get(actorId) || [];
    const previous = samples[samples.length - 1];
    let speed = vectorMagnitude(velocity);
    if (!Number.isFinite(speed) && previous && position && timeMs > previous.timeMs) {
      speed = distance(position, previous.position) / ((timeMs - previous.timeMs) / 1000);
    }
    samples.push({ timeMs, position, speed });
    byActor.set(actorId, samples);
  }
  return { byActor, count };
}

async function* ndjson(path) {
  const lines = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.trim()) continue;
    try { yield JSON.parse(line); } catch { /* The manifest count exposes malformed export rows. */ }
  }
}

function lastAtOrBefore(samples, timeMs) {
  for (let index = samples.length - 1; index >= 0; index--) if (samples[index].timeMs <= timeMs) return samples[index];
  return null;
}

function actorRow(actors, id) {
  if (!actors.has(id)) actors.set(id, { id, shots: 0, movementEligibleShots: 0, stoppedShots: 0, shotEvidence: [] });
  return actors.get(id);
}

function metric(metricId, status, value, sampleSize, coverage, reasonCode, reason) {
  return { metricId, definitionVersion: "1.0.0", status, value, sampleSize, coverage: round(coverage, 4), reasonCode, reason, evidenceIds: [] };
}

function capability(status, coverage, reason) { return { status, coverage, reason }; }
function vectorMagnitude(value) { return value ? Math.hypot(Number(value.x || 0), Number(value.y || 0), Number(value.z || 0)) : Number.NaN; }
function distance(a, b) { return a && b ? Math.hypot(Number(a.x || 0) - Number(b.x || 0), Number(a.y || 0) - Number(b.y || 0), Number(a.z || 0) - Number(b.z || 0)) : Number.NaN; }
function positiveNumber(value, fallback) { const number = Number(value); return Number.isFinite(number) && number > 0 ? number : fallback; }
function round(value, digits) { const scale = 10 ** digits; return Math.round(value * scale) / scale; }
