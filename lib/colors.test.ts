import assert from "node:assert/strict";
import test from "node:test";
import { rankAccentColor } from "./colors";

test("rank accents follow the competitive tier identity", () => {
  assert.equal(rankAccentColor("Ascendant 2"), "#6AE2AF");
  assert.equal(rankAccentColor("Immortal 3"), "#FF637D");
  assert.equal(rankAccentColor("Radiant"), "#F7D774");
  assert.equal(rankAccentColor("Unranked"), "#9299A6");
});
