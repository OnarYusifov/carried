import assert from "node:assert/strict";
import test from "node:test";
import { replayMatchIdFromFilename } from "./repository";

test("uses the standard replay filename as unverified match context", () => {
  assert.equal(
    replayMatchIdFromFilename("0DA9B35E-6C4C-4120-AD1D-2393571C848B.vrf"),
    "0da9b35e-6c4c-4120-ad1d-2393571c848b",
  );
  assert.equal(replayMatchIdFromFilename("renamed-replay.vrf"), undefined);
});
