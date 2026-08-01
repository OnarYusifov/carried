import assert from "node:assert/strict";
import test from "node:test";
import { publicAgentName } from "./agents";

test("developer codenames resolve to public agent names", () => {
  assert.equal(publicAgentName("Wushu"), "Jett");
  assert.equal(publicAgentName("Deadeye"), "Chamber");
  assert.equal(publicAgentName("/Game/Characters/Wushu/Wushu_PrimaryAsset"), "Jett");
});

test("unknown internal identifiers are never exposed", () => {
  assert.equal(publicAgentName("SecretNextAgent"), "Unknown agent");
});
