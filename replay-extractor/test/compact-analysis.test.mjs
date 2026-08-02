import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { compactReplayExport, ReplayExportContractError } from "../compact-analysis.mjs";

const matchId = "75e2a57e-3490-4de6-8772-8aaaaaaaaaaa";
const playerPuuid = "3f455275-e07b-4604-943a-111111111111";

test("compacts shots and movement into evidence without inventing unavailable state", async () => {
  const directory = await mkdtemp(join(tmpdir(), "compact-replay-test-"));
  try {
    await writeFile(join(directory, "manifest.json"), JSON.stringify({ schema_version: 5, source_sha256: "a".repeat(64), source_size_bytes: 10, counts: {}, limitations: [] }));
    await writeFile(join(directory, "movement.ndjson"), `${JSON.stringify({ type: "remote_character_movement", time_ms: 1000, actor_net_guid: 2, object_net_guid: 2, shooter_character_net_guid: 42, position: { x: 1, y: 2, z: 0 }, velocity: { x: 5, y: 0, z: 0 } })}\n`);
    await writeFile(join(directory, "events.ndjson"), [
      { type: "export_group_received", export_group_path: "/Game/GameModes/Bomb/BombGameState.BombGameState_C", actor_net_guid: 1, payload: { MatchID: matchId } },
      { type: "export_group_received", export_group_path: "/Game/GameModes/Bomb/BombPlayerState.BombPlayerState_C", actor_net_guid: 166, payload: { Subject: playerPuuid } },
      { type: "export_group_received", export_group_path: "/Game/GameModes/Bomb/BombPlayerState.BombPlayerState_C", actor_net_guid: 166, payload: { SpawnedCharacter: 42, PossessedCharacter: 42 } },
      { type: "valorant_shot_received", time_ms: 1100, actor_net_guid: 2, object_net_guid: 22, shot: { firing_player_state: 166, equippable: { name: "Vandal" }, fire_mode: "primary" } },
    ].map((event) => JSON.stringify(event)).join("\n") + "\n");
    const report = await compactReplayExport(directory, { stoppedVelocityThreshold: 30 });
    assert.equal(report.match.id, matchId);
    assert.equal(report.source.matchId, matchId);
    assert.equal(report.extraction.shotCount, 1);
    assert.equal(report.players.length, 1);
    assert.equal(report.players[0].subject, playerPuuid);
    assert.equal(report.players[0].metrics["combat.shots"].value, 1);
    assert.equal(report.players[0].metrics["movement.stopped_first_shot_rate"].status, "proxy");
    assert.equal(report.players[0].metrics["movement.stopped_first_shot_rate"].value, 100);
    assert.equal(report.capabilities.gameState.status, "partial");
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("rejects an export that cannot prove its authoritative MatchID", async () => {
  const directory = await mkdtemp(join(tmpdir(), "compact-replay-test-"));
  try {
    await writeFile(join(directory, "manifest.json"), JSON.stringify({ schema_version: 5, source_sha256: "b".repeat(64), source_size_bytes: 10 }));
    await writeFile(join(directory, "movement.ndjson"), "");
    await writeFile(join(directory, "events.ndjson"), "");
    await assert.rejects(
      compactReplayExport(directory),
      (error) => error instanceof ReplayExportContractError && error.code === "replay_match_id_missing",
    );
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("quarantines conflicting MatchIDs", async () => {
  const directory = await mkdtemp(join(tmpdir(), "compact-replay-test-"));
  try {
    await writeFile(join(directory, "manifest.json"), JSON.stringify({ schema_version: 5, source_sha256: "c".repeat(64), source_size_bytes: 10 }));
    await writeFile(join(directory, "movement.ndjson"), "");
    await writeFile(join(directory, "events.ndjson"), [matchId, "96115ff3-3c13-489d-8b7d-133333333333"]
      .map((id) => JSON.stringify({ type: "export_group_received", export_group_path: "/Game/GameModes/Bomb/BombGameState.BombGameState_C", payload: { match_id: id } }))
      .join("\n") + "\n");
    await assert.rejects(
      compactReplayExport(directory),
      (error) => error instanceof ReplayExportContractError
        && error.code === "replay_match_id_conflict"
        && error.terminalState === "quarantined",
    );
  } finally { await rm(directory, { recursive: true, force: true }); }
});
