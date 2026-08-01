import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  henrikApiKeyConfiguration,
  henrikConfigurationError,
  requireHenrikApiKey,
} from "./henrik-config";

const originalValue = process.env.HENRIK_API_KEY;

afterEach(() => {
  if (originalValue === undefined) delete process.env.HENRIK_API_KEY;
  else process.env.HENRIK_API_KEY = originalValue;
});

test("reads the canonical Henrik key at request time", () => {
  process.env.HENRIK_API_KEY = "  canonical-key  ";
  assert.equal(requireHenrikApiKey(), "canonical-key");
  assert.deepEqual(henrikApiKeyConfiguration(), { configured: true });
});

test("reports service visibility without exposing a credential", () => {
  delete process.env.HENRIK_API_KEY;
  const error = henrikConfigurationError();
  assert.match(error ?? "", /not visible to this running service/i);
  assert.match(error ?? "", /HENRIK_API_KEY/);
  assert.throws(() => requireHenrikApiKey(), /original carried-web Dokploy application/);
});
