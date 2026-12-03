import assert from "node:assert/strict";
import test from "node:test";

import { applyRulesPatch, prepareContent } from "./rules.ts";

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

test("silence and a token are not sent", () => {
  assert.deepEqual(prepareContent("  ", "secret-token-value"), { post: false, reason: "silence" });
  assert.deepEqual(prepareContent("SILENCE", "secret-token-value"), { post: false, reason: "silence" });
  assert.throws(() => prepareContent("the token is secret-token-value", "secret-token-value"), /was not sent/);
  assert.equal(prepareContent("hello", "secret-token-value").post, true);
});
