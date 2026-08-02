import assert from "node:assert/strict";
import test from "node:test";
import { deferredReplayRoute, verifiedReplayRoute } from "../replay-routing.mjs";

const expected = "75e2a57e-3490-4de6-8772-8aaaaaaaaaaa";
const different = "96115ff3-3c13-489d-8b7d-133333333333";

test("does not promote match-page context to a verified MatchID", () => {
  assert.deepEqual(deferredReplayRoute(expected), {
    status: "organized",
    expectedMatchId: expected,
    actualMatchId: null,
    verification: "deferred",
    association: "match-upload-context",
    extraction: "deferred",
  });
});

test("routes parser-verified exact, redirected, and bulk uploads", () => {
  assert.equal(verifiedReplayRoute(expected, expected).status, "matched");
  assert.equal(verifiedReplayRoute(expected, different).status, "redirected");
  assert.equal(verifiedReplayRoute(null, different).status, "organized");
  assert.equal(verifiedReplayRoute(expected, different).actualMatchId, different);
});
