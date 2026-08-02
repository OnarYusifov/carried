export function deferredReplayRoute(expectedValue) {
  const expected = replayUuid(expectedValue);
  return {
    status: expected ? "organized" : "unassigned",
    expectedMatchId: expected,
    actualMatchId: null,
    verification: "deferred",
    association: expected ? "match-upload-context" : "raw-corpus",
    extraction: "deferred",
  };
}

export function verifiedReplayRoute(expectedValue, actualValue, extra = {}) {
  const expected = replayUuid(expectedValue);
  const actual = replayUuid(actualValue);
  if (!actual) throw new Error("A verified replay route requires an authoritative MatchID.");
  return {
    status: expected ? expected === actual ? "matched" : "redirected" : "organized",
    expectedMatchId: expected,
    actualMatchId: actual,
    verification: "parser",
    extraction: "complete",
    ...extra,
  };
}

export function replayUuid(value) {
  const rendered = typeof value === "string" ? value.trim().toLowerCase() : "";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(rendered)
    ? rendered
    : null;
}
