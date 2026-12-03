import assert from "node:assert/strict";
import test from "node:test";

import { parseCommand } from "./cli.ts";

test("onboarding flags stay a short command", () => {
  assert.deepEqual(
    parseCommand(["onboard", "--token-file", "token", "--org", "Acme", "--seat", "desk", "--guild", "100000000000000009"]),
    {
      command: "onboard",
      tokenFile: "token",
      org: "Acme",
      seat: "desk",
      guildId: "100000000000000009",
      mark: undefined,
    },
  );
  assert.deepEqual(parseCommand(["onboard", "--mark", "invited"]).command, "onboard");
});

test("template create keeps the name, org, and seat together", () => {
  const parsed = parseCommand(["template", "create", "--name", "Front desk", "--org", "Acme", "--seat", "desk"]);
  assert.equal(parsed.command, "template");
  if (parsed.command !== "template" || parsed.action !== "create") return;
  assert.equal(parsed.name, "Front desk");
  assert.equal(parsed.seat, "desk");
});

test("rules set collects repeated channels and gates", () => {
  const parsed = parseCommand([
    "rules",
    "set",
    "--org",
    "Acme",
    "--dm",
    "off",
    "--threads",
    "on",
    "--channel",
    "100000000000000002",
    "--channel",
    "100000000000000003",
    "--gate",
    "No private keys.",
  ]);
  assert.equal(parsed.command, "rules");
  if (parsed.command !== "rules") return;
  assert.equal(parsed.action, "set");
  assert.equal(parsed.patch.dm, false);
  assert.equal(parsed.patch.threads, true);
  assert.deepEqual(parsed.patch.channelIds, ["100000000000000002", "100000000000000003"]);
  assert.deepEqual(parsed.patch.gates, ["No private keys."]);
});
