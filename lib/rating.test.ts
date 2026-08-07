import assert from "node:assert/strict";
import test from "node:test";
import { GRADE_COLORS } from "./rating";

test("C and S tiers have distinct colors", () => {
  assert.equal(GRADE_COLORS.C, "#38bdf8");
  assert.notEqual(GRADE_COLORS.C, GRADE_COLORS.S);
});
