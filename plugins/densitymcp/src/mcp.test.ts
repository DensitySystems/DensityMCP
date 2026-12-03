import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import type { DiscordApi } from "./discord.ts";
import { createDensityMcpServer } from "./mcp.ts";

const secret = "super-secret-token-value";
const outsider = "100000000000000005";
const channelId = "100000000000000002";

function api(): DiscordApi & { opened: string[] } {
  const opened: string[] = [];
  return {
    opened,
    async me() {
      return { id: "100000000000000001", username: "Harness" };
    },
    async getChannel(id) {
      return { id, type: id === channelId ? 0 : 11, parent_id: channelId };
    },
    async listGuildChannels() {
      return [{ id: channelId, type: 0, name: "general" }];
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
    async send(id, content) {
      return { id: "100000000000000030", channel_id: id, content, author: { id: "100000000000000001", username: "Harness", bot: true } };
    },
    async openDm(userId) {
      opened.push(userId);
      return { id: "100000000000000008", type: 1 };
    },
    async threadFromMessage() {
      return { id: "100000000000000003", type: 11, parent_id: channelId, name: "thread" };
    },
    async startThread() {
      return { id: "100000000000000003", type: 11, parent_id: channelId, name: "thread" };
    },
  };
}

async function session(home: string, discord: DiscordApi) {
  const server = createDensityMcpServer({ home, api: discord, secret });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "discord-ai-test", version: "0.1.0" });
  await client.connect(clientTransport);
  return client;
}

function payload(result: { content: unknown; isError?: boolean }): { text: string; isError: boolean } {
  const content = result.content as { type: string; text?: string }[];
  return { text: content.map((item) => item.text ?? "").join("\n"), isError: result.isError === true };
}

test("the tool list is annotated for a directory listing", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "discord-ai-mcp-"));
  const client = await session(home, api());
  const listed = await client.listTools();
  const names = listed.tools.map((tool) => tool.name);
  assert.deepEqual(names, [
    "subscription_status",
    "subscription_mark",
    "rules_show",
    "rules_set",
    "template_list",
    "template_create",
    "template_add",
    "discord_pm",
    "discord_say",
    "discord_reply",
    "discord_thread",
    "discord_history",
    "discord_inbox",
  ]);
  for (const tool of listed.tools) {
    assert.equal(typeof tool.annotations?.title, "string");
    assert.equal(tool.annotations?.title?.length > 0, true);
    assert.equal("readOnlyHint" in (tool.annotations ?? {}), true);
    assert.equal("destructiveHint" in (tool.annotations ?? {}), true);
  }
  await client.close();
});

test("a direct message outside the org is refused until a human says yes", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "discord-ai-mcp-"));
  const discord = api();
  const client = await session(home, discord);
  await client.callTool({ name: "rules_set", arguments: { org: "Acme", seat: "desk" } });
  const refused = payload(await client.callTool({
    name: "discord_pm",
    arguments: { user_id: outsider, content: `hello ${secret}` },
  }));
  assert.equal(refused.isError, true);
  assert.match(refused.text, /was not sent|human yes/);
  assert.equal(refused.text.includes(secret), false);
  assert.equal(discord.opened.length, 0);

  const allowed = payload(await client.callTool({
    name: "discord_pm",
    arguments: { user_id: outsider, content: "hello", human_yes: true },
  }));
  assert.equal(allowed.isError, false);
  assert.equal(discord.opened[0], outsider);
  const status = payload(await client.callTool({ name: "subscription_status", arguments: {} }));
  assert.equal(status.text.includes(secret), false);
  await client.close();
});

test("a bot template speaks with its own org rules after it is added to a server", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "discord-ai-mcp-"));
  const discord = api();
  const client = await session(home, discord);
  const guild = "100000000000000009";

  const created = payload(await client.callTool({
    name: "template_create",
    arguments: { name: "Front desk", org: "Lobby", seat: "greeter", summary: "Greets the room" },
  }));
  assert.equal(created.isError, false);
  assert.match(created.text, /front-desk/);
  assert.equal(created.text.includes(secret), false);

  const added = payload(await client.callTool({
    name: "template_add",
    arguments: { template_id: "front-desk", guild_id: guild },
  }));
  assert.equal(added.isError, false);
  assert.match(added.text, /client_id=100000000000000001/);
  assert.match(added.text, new RegExp(`guild_id=${guild}`));
  assert.match(added.text, /disable_guild_select=true/);
  assert.equal(added.text.includes(secret), false);

  await client.callTool({
    name: "rules_set",
    arguments: { org: "Acme", seat: "desk", org_member_ids: [outsider] },
  });

  const active = payload(await client.callTool({
    name: "discord_pm",
    arguments: { user_id: outsider, content: "hello from the seat" },
  }));
  assert.equal(active.isError, false);

  const templated = payload(await client.callTool({
    name: "discord_pm",
    arguments: { user_id: outsider, content: "hello from the template", template_id: "front-desk" },
  }));
  assert.equal(templated.isError, true);
  assert.match(templated.text, /human yes/);
  assert.equal(templated.text.includes(secret), false);
  await client.close();
});
