import assert from "node:assert/strict";
import test from "node:test";
import {
  agentCatalog,
  resolveAgentDisplayName,
  resolveAgentReference,
} from "../agent-catalog.mjs";

test("resolves every catalog agent by UUID, developer name, display name, and Unreal path", () => {
  assert.equal(agentCatalog.length, 29);
  for (const agent of agentCatalog) {
    assert.equal(resolveAgentDisplayName(agent.uuid), agent.displayName);
    assert.equal(resolveAgentDisplayName(agent.developerName), agent.displayName);
    assert.equal(resolveAgentDisplayName(agent.displayName), agent.displayName);
    assert.equal(
      resolveAgentDisplayName(`/Game/Characters/${agent.developerName}/${agent.developerName}_PC.${agent.developerName}_PC_C`),
      agent.displayName,
    );
  }
});

test("uses unique ability ownership only as a compatibility fallback", () => {
  const chamber = resolveAgentReference("Headhunter");
  assert.equal(chamber?.agent.displayName, "Chamber");
  assert.equal(chamber?.matchedBy, "ability");
  assert.equal(resolveAgentDisplayName("Headhunter", { allowAbilityAlias: false }), null);
});

test("never exposes an unknown internal identifier as a display name", () => {
  assert.equal(resolveAgentDisplayName("FutureAgent_Internal_TestName"), null);
  assert.equal(resolveAgentDisplayName(""), null);
  assert.equal(resolveAgentDisplayName(null), null);
});
