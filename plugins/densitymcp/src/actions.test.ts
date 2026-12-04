import assert from "node:assert/strict";
import test from "node:test";

import { collectInbox, openThread, pmUser, reply, say, type SendResult } from "./actions.ts";
import type { DiscordApi, DiscordMessage } from "./discord.ts";
import type { Channel } from "./policy.ts";
import { defaultRules, type OperationRules } from "./rules.ts";

const bot = "100000000000000001";
const serverChannel = "100000000000000002";
const threadChannel = "100000000000000003";
const member = "100000000000000004";
const outsider = "100000000000000005";
const sourceMessage = "100000000000000006";
const dmChannel = "100000000000000008";

function rules(patch: Partial<OperationRules> = {}): OperationRules {
  return {
    ...defaultRules("Acme", "desk", "100000000000000009"),
    orgMemberIds: [member],
    ...patch,
    allow: { ...defaultRules("Acme", "desk").allow, ...patch.allow },
  };
}

function message(id: string, channelId: string, authorId: string, content: string): DiscordMessage {
  return { id, channel_id: channelId, content, author: { id: authorId, username: "ada" } };
}

function harness(seed: Channel[]) {
  const channels = new Map(seed.map((channel) => [channel.id, channel]));
  const apiMessages = new Map<string, DiscordMessage[]>();
  const sent: { channelId: string; content: string; replyTo?: string }[] = [];
  const opened: string[] = [];
  const threads: { parentId: string; messageId?: string; name: string }[] = [];
  let sequence = 200;
  const api: DiscordApi = {
    async me() {
      return { id: bot, username: "Harness" };
    },
    async getChannel(id) {
      const channel = channels.get(id);
      if (!channel) throw new Error(`missing ${id}`);
      return channel;
    },
    async listGuildChannels() {
      return [...channels.values()].filter((channel) => channel.type === 0);
    },
    async listOpenThreads() {
      return [...channels.values()].filter((channel) => channel.type === 11);
    },
    async listDmChannels() {
      return [...channels.values()].filter((channel) => channel.type === 1);
    },
    async recentMessages(channelId, limit, before) {
      const rows = [...(apiMessages.get(channelId) ?? [])].sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? 1 : -1));
      const filtered = before ? rows.filter((row) => BigInt(row.id) < BigInt(before)) : rows;
      return filtered.slice(0, limit);
    },
    async send(channelId, content, replyTo) {
      sent.push({ channelId, content, replyTo });
      sequence += 1;
      return message(String(sequence).padStart(18, "1"), channelId, bot, content);
    },
    async openDm(userId) {
      opened.push(userId);
      return { id: dmChannel, type: 1 };
    },
    async threadFromMessage(channelId, messageId, name) {
      threads.push({ parentId: channelId, messageId, name });
      const thread = { id: threadChannel, type: 11, parent_id: channelId, name };
      channels.set(thread.id, thread);
      return thread;
    },
    async startThread(channelId, name) {
      threads.push({ parentId: channelId, name });
      const thread = { id: threadChannel, type: 11, parent_id: channelId, name };
      channels.set(thread.id, thread);
      return thread;
    },
  };
  return { api, sent, opened, threads, apiMessages, channels };
}

const server: Channel = { id: serverChannel, type: 0, name: "general" };
const thread: Channel = { id: threadChannel, type: 11, name: "topic", parent_id: serverChannel };

test("a direct message to someone outside the org waits for a human yes", async () => {
  const box = harness([server]);
  const deps = { api: box.api, rules: rules(), secret: "super-secret-token-value" };
  await assert.rejects(
    () => pmUser(deps, { userId: outsider, content: "hello", humanYes: false }),
    /human yes/,
  );
  assert.equal(box.opened.length, 0);
  const sent = await pmUser(deps, { userId: outsider, content: "hello", humanYes: true });
  assert.equal(box.opened[0], outsider);
  assert.equal(box.sent[0]?.channelId, dmChannel);
  assert.equal((sent as SendResult).posted, true);
});

test("an org member can be messaged, and a refused seat never opens a DM", async () => {
  const box = harness([server]);
  await pmUser(
    { api: box.api, rules: rules(), secret: null },
    { userId: member, content: "hello", humanYes: false },
  );
  assert.equal(box.opened.length, 1);
  await assert.rejects(
    () => pmUser(
      { api: box.api, rules: rules({ allow: { dm: false, servers: true, threads: true } }), secret: null },
      { userId: member, content: "hello", humanYes: true },
    ),
    /Direct messages are off/,
  );
});

test("a server reply can open a thread, and a thread reply stays in the thread", async () => {
  const box = harness([server, thread]);
  const deps = { api: box.api, rules: rules(), secret: null };
  const opened = await reply(deps, {
    channelId: serverChannel,
    messageId: sourceMessage,
    content: "Here is the answer",
    thread: true,
    humanYes: false,
  });
  assert.equal(box.threads[0]?.messageId, sourceMessage);
  assert.equal(box.sent[0]?.channelId, threadChannel);
  assert.equal(opened.posted && opened.threadId, threadChannel);

  box.sent.length = 0;
  await reply(deps, {
    channelId: threadChannel,
    messageId: sourceMessage,
    content: "Follow up",
    thread: false,
    humanYes: false,
  });
  assert.equal(box.sent[0]?.channelId, threadChannel);
  assert.equal(box.sent[0]?.replyTo, sourceMessage);
});

test("thread replies are refused when the seat turns threads off", async () => {
  const box = harness([server, thread]);
  await assert.rejects(
    () => say(
      { api: box.api, rules: rules({ allow: { dm: true, servers: true, threads: false } }), secret: null },
      { channelId: threadChannel, content: "no", humanYes: false },
    ),
    /Thread messages are off/,
  );
  assert.equal(box.sent.length, 0);
});

test("a channel list blocks other rooms, and silence sends nothing", async () => {
  const box = harness([server, { id: "100000000000000010", type: 0, name: "other" }]);
  const deps = {
    api: box.api,
    rules: rules({ channelIds: [serverChannel] }),
    secret: null,
  };
  await assert.rejects(
    () => say(deps, { channelId: "100000000000000010", content: "hi", humanYes: false }),
    /channel list/,
  );
  const quiet = await say(deps, { channelId: serverChannel, content: "SILENCE", humanYes: false });
  assert.deepEqual(quiet, { posted: false, reason: "silence" });
  assert.equal(box.sent.length, 0);
});

test("an open direct message still waits for a human yes", async () => {
  const outsiderDm: Channel = { id: dmChannel, type: 1, recipientIds: [outsider] };
  const memberDm: Channel = { id: "100000000000000011", type: 1, recipientIds: [member] };
  const blankDm: Channel = { id: "100000000000000012", type: 1, recipientIds: [] };
  const groupDm: Channel = { id: "100000000000000013", type: 3, recipientIds: [member, outsider] };
  const box = harness([outsiderDm, memberDm, blankDm, groupDm]);
  const deps = { api: box.api, rules: rules(), secret: null };

  await assert.rejects(
    () => say(deps, { channelId: dmChannel, content: "hello", humanYes: false }),
    /human yes/,
  );
  await assert.rejects(
    () => say(deps, { channelId: dmChannel, content: "hello", userId: member, humanYes: false }),
    /human yes/,
  );
  assert.equal(box.sent.length, 0);

  const sent = await say(deps, { channelId: dmChannel, content: "hello", humanYes: true });
  assert.equal(sent.posted, true);
  assert.equal(box.sent[0]?.channelId, dmChannel);

  const memberSent = await say(deps, { channelId: memberDm.id, content: "hello", humanYes: false });
  assert.equal(memberSent.posted, true);

  await assert.rejects(
    () => say(deps, { channelId: blankDm.id, content: "hello", humanYes: true }),
    /no recipient/,
  );
  await assert.rejects(
    () => say(deps, { channelId: groupDm.id, content: "hello", humanYes: false }),
    /human yes/,
  );
});

test("silence does not open a thread", async () => {
  const box = harness([server]);
  const quiet = await openThread(
    { api: box.api, rules: rules(), secret: null },
    { channelId: serverChannel, name: "Launch", content: "SILENCE" },
  );
  assert.deepEqual(quiet, { posted: false, reason: "silence" });
  assert.equal(box.threads.length, 0);
  assert.equal(box.sent.length, 0);
});

test("opening a thread posts the first line in the new thread", async () => {
  const box = harness([server]);
  const result = await openThread(
    { api: box.api, rules: rules(), secret: null },
    { channelId: serverChannel, name: "Launch", content: "First line" },
  );
  assert.equal(result.posted && result.channelId, threadChannel);
  assert.equal(box.sent[0]?.content, "First line");
});

test("the first inbox call marks the tip and the next call returns a new message", async () => {
  const box = harness([server]);
  box.apiMessages.set(serverChannel, [message("100000000000000020", serverChannel, outsider, "old")]);
  const deps = { api: box.api, rules: rules(), secret: null, botUserId: bot };
  const first = await collectInbox(deps, {});
  assert.equal(first.messages.length, 0);
  assert.equal(first.cursors[serverChannel], "100000000000000020");

  box.apiMessages.set(serverChannel, [
    message("100000000000000021", serverChannel, outsider, "new"),
    message("100000000000000020", serverChannel, outsider, "old"),
  ]);
  const second = await collectInbox(deps, first.cursors);
  assert.equal(second.messages.length, 1);
  assert.equal(second.messages[0]?.content, "new");
  assert.equal(second.messages[0]?.place, "server");
});

test("a full inbox page walks back toward the cursor and warns when the window is still short", async () => {
  const box = harness([server]);
  const cursor = "100000000000000100";
  const rows = Array.from({ length: 600 }, (_item, index) => {
    const id = String(100000000000000101n + BigInt(index));
    return message(id, serverChannel, outsider, `m${index}`);
  });
  box.apiMessages.set(serverChannel, rows);
  const deps = { api: box.api, rules: rules(), secret: null, botUserId: bot };
  const caught = await collectInbox(deps, { [serverChannel]: cursor });
  assert.equal(caught.messages.length, 500);
  assert.equal(caught.warnings.length, 1);
  assert.match(caught.warnings[0] ?? "", /were not returned/);
  const ids = caught.messages.map((item) => BigInt(item.messageId));
  const oldest = ids.reduce((low, id) => (id < low ? id : low));
  assert.equal(oldest > BigInt(cursor), true);
  assert.equal(caught.messages.some((item) => item.messageId === "100000000000000101"), false);
  assert.equal(caught.cursors[serverChannel], "100000000000000700");
});
