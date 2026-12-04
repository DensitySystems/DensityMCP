import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { productVersion } from "./version.ts";

function readVersion(relativeUrl: string): string {
  const parsed = JSON.parse(readFileSync(new URL(relativeUrl, import.meta.url), "utf8")) as { version?: string; plugins?: { version?: string }[] };
  return parsed.version ?? parsed.plugins?.[0]?.version ?? "";
}

test("the package version is the only copy the runtime and the marketplace use", () => {
  const version = productVersion();
  assert.equal(version, readVersion("../package.json"));
  assert.equal(version, readVersion("../plugin.json"));
  assert.equal(version, readVersion("../../../.grok-plugin/marketplace.json"));
  assert.equal(version, readVersion("../../../.claude-plugin/marketplace.json"));
});
