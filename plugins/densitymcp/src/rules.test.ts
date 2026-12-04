import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { applyRulesPatch, defaultRules, prepareContent } from "./rules.ts";
import { readRules, writeRules } from "./store.ts";

test("the first rules need an org and a seat", () => {
  assert.throws(() => applyRulesPatch(null, { org: "Acme" }), /org and the seat/);
  const rules = applyRulesPatch(null, { org: "Acme", seat: "desk" });
  assert.equal(rules.engine, "desktop-cli");
  assert.equal(rules.humanYesOutsideOrg, true);
  assert.equal(rules.allow.dm, true);
  assert.equal(rules.allow.threads, true);
});

test("a later patch keeps fields that were not named", () => {
  const rules = applyRulesPatch(null, { org: "Acme", seat: "desk" });
  const next = applyRulesPatch(rules, { dm: false, gates: ["Stay in the server."] });
  assert.equal(next.seat, "desk");
  assert.equal(next.allow.dm, false);
  assert.equal(next.allow.servers, true);
  assert.deepEqual(next.gates, ["Stay in the server."]);
});

test("a hand-edited rules file has to match the schema", () => {
  const home = mkdtempSync(path.join(tmpdir(), "densitymcp-rules-"));
  const file = path.join(home, "rules.json");
  assert.equal(readRules(file), null);
  writeFileSync(file, "{");
  assert.throws(() => readRules(file), /not valid JSON/);
  writeFileSync(file, JSON.stringify({ engine: "desktop-cli", allow: { dm: true } }));
  assert.throws(() => readRules(file), /invalid/);
  writeRules(file, defaultRules("Acme", "desk"));
  assert.equal(readRules(file)?.seat, "desk");
});

test("silence and a token are not sent", () => {
  assert.deepEqual(prepareContent("  ", "secret-token-value"), { post: false, reason: "silence" });
  assert.deepEqual(prepareContent("SILENCE", "secret-token-value"), { post: false, reason: "silence" });
  assert.throws(() => prepareContent("the token is secret-token-value", "secret-token-value"), /was not sent/);
  assert.equal(prepareContent("hello", "secret-token-value").post, true);
});
