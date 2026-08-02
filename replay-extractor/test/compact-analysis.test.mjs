import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { compactReplayExport } from "../compact-analysis.mjs";

test("compacts shots and movement into evidence without inventing unavailable state", async () => {
  const directory = await mkdtemp(join(tmpdir(), "compact-replay-test-"));
  try {
    await writeFile(join(directory, "manifest.json"), JSON.stringify({ schema_version: 5, source_sha256: "a".repeat(64), source_size_bytes: 10, counts: {}, limitations: [] }));
    await writeFile(join(directory, "movement.ndjson"), `${JSON.stringify({ type: "remote_character_movement", time_ms: 1000, actor_net_guid: 42, position: { x: 1, y: 2, z: 0 }, velocity: { x: 5, y: 0, z: 0 } })}\n`);
    await writeFile(join(directory, "events.ndjson"), `${JSON.stringify({ type: "valorant_shot_received", time_ms: 1100, actor_net_guid: 42, shot: { equippable: { name: "Vandal" }, fire_mode: "primary" } })}\n`);
    const report = await compactReplayExport(directory, { stoppedVelocityThreshold: 30 });
    assert.equal(report.extraction.shotCount, 1);
    assert.equal(report.players[0].metrics["combat.shots"].value, 1);
    assert.equal(report.players[0].metrics["movement.stopped_first_shot_rate"].status, "proxy");
    assert.equal(report.players[0].metrics["movement.stopped_first_shot_rate"].value, 100);
    assert.equal(report.capabilities.gameState.status, "unavailable");
  } finally { await rm(directory, { recursive: true, force: true }); }
});
