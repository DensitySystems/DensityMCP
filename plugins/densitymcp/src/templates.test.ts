import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import type { DiscordApi } from "./discord.ts";
import { readRules, readSubscription } from "./store.ts";
import { addTemplateToServer, createTemplate, listTemplates, templateView } from "./templates.ts";

const guild = "100000000000000009";

function api(): DiscordApi {
  return {
    async me() {
      return { id: "100000000000000001", username: "FrontDesk" };
    },
    async getChannel() {
      throw new Error("unused");
    },
    async listGuildChannels() {
      return [];
    },
    async listOpenThreads() {
      return [];
    },
    async listDmChannels() {
      return [];
    },
    async recentMessages() {
      return [];
    },
    async send() {
      throw new Error("unused");
    },
    async openDm() {
      throw new Error("unused");
    },
    async threadFromMessage() {
      throw new Error("unused");
    },
    async startThread() {
      throw new Error("unused");
    },
  };
}

test("a bot template can be added to one server without writing the token into the record", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "densitymcp-"));
  const tokenFile = path.join(home, "token");
  writeFileSync(tokenFile, "super-secret-token-value\n", { mode: 0o600 });
  chmodSync(tokenFile, 0o600);

  const created = createTemplate(home, { name: "Front desk", org: "Acme", seat: "desk", summary: "Greets the room" });
  assert.equal(created.id, "front-desk");
  assert.equal(templateView(created).tokenBound, false);
  assert.throws(() => createTemplate(home, { name: "Front desk", org: "Acme", seat: "desk" }), /already exists/);

  const added = await addTemplateToServer({
    home,
    id: "front-desk",
    guildId: guild,
    tokenFile,
    api: api(),
  });
  assert.match(added.invite, /client_id=100000000000000001/);
  assert.match(added.invite, new RegExp(`guild_id=${guild}`));
  assert.match(added.invite, /disable_guild_select=true/);
  assert.equal(added.view.tokenBound, true);
  assert.equal(added.view.botUsername, "FrontDesk");
  assert.deepEqual(added.view.guildIds, [guild]);
  assert.equal(JSON.stringify(listTemplates(home)).includes("super-secret-token-value"), false);
  assert.equal(readRules(path.join(home, "rules.json"))?.seat, "desk");
  assert.equal(readSubscription(path.join(home, "subscription.json"))?.activeTemplateId, "front-desk");

  const again = await addTemplateToServer({ home, id: "front-desk", guildId: guild, api: api() });
  assert.deepEqual(again.view.guildIds, [guild]);
});
