import assert from "node:assert/strict";
import test from "node:test";
import { progressFromCounts } from "./progress";

test("contributor levels advance at square replay thresholds", () => {
  assert.deepEqual(progressFromCounts(0, 0, 0, 0), {
    retainedReplays: 0,
    totalSubmissions: 0,
    pending: 0,
    needsAttention: 0,
    xp: 0,
    level: 1,
    currentLevelStart: 0,
    nextLevelAt: 1,
  });
  assert.equal(progressFromCounts(1, 1, 0, 0).level, 2);
  assert.equal(progressFromCounts(3, 3, 0, 0).level, 2);
  assert.equal(progressFromCounts(4, 4, 0, 0).level, 3);
  assert.equal(progressFromCounts(9, 9, 0, 0).xp, 900);
});
