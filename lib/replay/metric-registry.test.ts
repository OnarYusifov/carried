import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { metricRegistry, validateMetricRegistry } from "./metric-registry";

describe("metric registry", () => {
  it("contains unique, complete, versioned definitions", () => {
    assert.ok(metricRegistry.length >= 60);
    assert.deepEqual(validateMetricRegistry(), []);
  });

  it("blocks aggregate-only and coaching metrics behind WPA", () => {
    for (const definition of metricRegistry) {
      if (definition.domain === "coaching" || definition.id.includes("wpa")) {
        assert.equal(definition.releaseGate, "wpa");
        assert.equal(definition.aggregation, "never");
      }
    }
  });
});
