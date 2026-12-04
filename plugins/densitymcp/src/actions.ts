import type { DiscordApi, DiscordMessage } from "./discord.ts";
import { threadName } from "./ids.ts";
import {
  assertChannelAllowed,
  assertDmRecipients,
  assertHumanYes,
  assertPlace,
  assertRulesReady,
  placeOf,
  requirePlace,
  type Channel,
} from "./policy.ts";
import { prepareContent, RuleError, type OperationRules } from "./rules.ts";

export type SendResult =
  | { posted: false; reason: "silence"; threadId?: string }
  | { posted: true; channelId: string; messageId: string; threadId?: string };

export type InboxItem = {
  channelId: string;
  place: "dm" | "server" | "thread";
  messageId: string;
  authorId: string;
  authorName: string;
  content: string;
};

type Deps = {
  api: DiscordApi;
  rules: OperationRules | null;
  secret: string | null;
};

function ready(deps: Deps): OperationRules {
  return assertRulesReady(deps.rules);
}

async function loadChannel(api: DiscordApi, channelId: string): Promise<Channel> {
  return api.getChannel(channelId);
}

export async function pmUser(
  deps: Deps,
  input: { userId: string; content: string; humanYes: boolean },
): Promise<SendResult> {
  const rules = ready(deps);
  assertPlace(rules, "dm");
  assertHumanYes(rules, input.userId, input.humanYes);
  const prepared = prepareContent(input.content, deps.secret);
  if (!prepared.post) return { posted: false, reason: "silence" };
  const channel = await deps.api.openDm(input.userId);
  const message = await deps.api.send(channel.id, prepared.text);
  return { posted: true, channelId: channel.id, messageId: message.id };
}

export async function say(
  deps: Deps,
  input: { channelId: string; content: string; userId?: string; humanYes: boolean },
): Promise<SendResult> {
  const rules = ready(deps);
  const channel = await loadChannel(deps.api, input.channelId);
  const place = placeOf(channel.type);
  if (place === "other") requirePlace(channel, "server");
  const kind = place === "dm" ? "dm" : place === "thread" ? "thread" : "server";
  assertPlace(rules, kind);
  assertChannelAllowed(rules, channel);
  if (place === "dm") assertDmRecipients(rules, channel, input.humanYes);
  else if (input.userId) assertHumanYes(rules, input.userId, input.humanYes);
  const prepared = prepareContent(input.content, deps.secret);
  if (!prepared.post) return { posted: false, reason: "silence" };
  const message = await deps.api.send(channel.id, prepared.text);
  return { posted: true, channelId: channel.id, messageId: message.id };
}

export async function reply(
  deps: Deps,
  input: {
    channelId: string;
    messageId: string;
    content: string;
    thread: boolean;
    threadName?: string;
    userId?: string;
    humanYes: boolean;
  },
): Promise<SendResult> {
  const rules = ready(deps);
  const channel = await loadChannel(deps.api, input.channelId);
  const place = placeOf(channel.type);
  if (input.userId) assertHumanYes(rules, input.userId, input.humanYes);
  const prepared = prepareContent(input.content, deps.secret);

  if (place === "thread") {
    assertPlace(rules, "thread");
    assertChannelAllowed(rules, channel);
    if (!prepared.post) return { posted: false, reason: "silence" };
    const message = await deps.api.send(channel.id, prepared.text, input.messageId);
    return { posted: true, channelId: channel.id, messageId: message.id, threadId: channel.id };
  }

  if (place !== "server") {
    requirePlace(channel, "server");
  }
  assertChannelAllowed(rules, channel);

  if (input.thread) {
    assertPlace(rules, "server");
    assertPlace(rules, "thread");
    if (!prepared.post) return { posted: false, reason: "silence" };
    const name = threadName(input.threadName?.trim() || prepared.text);
    const thread = await deps.api.threadFromMessage(channel.id, input.messageId, name);
    const message = await deps.api.send(thread.id, prepared.text);
    return { posted: true, channelId: thread.id, messageId: message.id, threadId: thread.id };
  }

  assertPlace(rules, "server");
  if (!prepared.post) return { posted: false, reason: "silence" };
  const message = await deps.api.send(channel.id, prepared.text, input.messageId);
  return { posted: true, channelId: channel.id, messageId: message.id };
}

export async function openThread(
  deps: Deps,
  input: { channelId: string; name: string; content: string; messageId?: string },
): Promise<SendResult & { threadId?: string }> {
  const rules = ready(deps);
  const channel = await loadChannel(deps.api, input.channelId);
  const place = placeOf(channel.type);
  if (place === "thread") {
    throw new RuleError("That channel is already a thread. Reply in it.");
  }
  requirePlace(channel, "server");
  assertPlace(rules, "server");
  assertPlace(rules, "thread");
  assertChannelAllowed(rules, channel);
  const prepared = prepareContent(input.content, deps.secret);
  if (!prepared.post) return { posted: false, reason: "silence" };
  const name = threadName(input.name);
  const thread = input.messageId
    ? await deps.api.threadFromMessage(channel.id, input.messageId, name)
    : await deps.api.startThread(channel.id, name);
  const message = await deps.api.send(thread.id, prepared.text);
  return { posted: true, channelId: thread.id, messageId: message.id, threadId: thread.id };
}

export async function readHistory(
  deps: Deps,
  input: { channelId: string; limit: number },
): Promise<{ channelId: string; place: string; messages: DiscordMessage[] }> {
  const rules = ready(deps);
  const channel = await loadChannel(deps.api, input.channelId);
  const place = placeOf(channel.type);
  if (place === "other") requirePlace(channel, "server");
  assertPlace(rules, place === "dm" ? "dm" : place === "thread" ? "thread" : "server");
  assertChannelAllowed(rules, channel);
  const messages = await deps.api.recentMessages(channel.id, input.limit);
  return { channelId: channel.id, place, messages };
}

export async function collectInbox(
  deps: Deps & { botUserId: string; cursorPrefix?: string },
  cursors: Record<string, string>,
): Promise<{ messages: InboxItem[]; cursors: Record<string, string>; warnings: string[] }> {
  const rules = ready(deps);
  const next = { ...cursors };
  const warnings: string[] = [];
  const channels = await watchChannels(deps.api, rules, warnings);
  const fresh: InboxItem[] = [];

  for (const channel of channels) {
    const place = placeOf(channel.type);
    if (place !== "dm" && place !== "server" && place !== "thread") continue;
    const key = deps.cursorPrefix ? `${deps.cursorPrefix}:${channel.id}` : channel.id;
    const cursor = next[key];
    let rows: DiscordMessage[] = [];
    let truncated = false;
    try {
      if (!cursor) {
        rows = await deps.api.recentMessages(channel.id, inboxPageSize);
      } else {
        const page = await readSinceCursor(deps.api, channel.id, cursor);
        rows = page.rows;
        truncated = page.truncated;
      }
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : "Could not read a channel.");
      continue;
    }
    if (!cursor) {
      const newest = rows[0];
      if (newest) next[key] = newest.id;
      continue;
    }
    if (truncated) {
      const oldest = rows[rows.length - 1];
      warnings.push(
        oldest
          ? `Channel ${channel.id} has messages newer than the cursor and older than ${oldest.id}. Those were not returned.`
          : `Channel ${channel.id} has messages newer than the cursor that were not returned.`,
      );
    }
    const unseen = rows.filter((row) => BigInt(row.id) > BigInt(cursor) && row.author.id !== deps.botUserId);
    unseen.sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
    for (const row of unseen) {
      fresh.push({
        channelId: channel.id,
        place,
        messageId: row.id,
        authorId: row.author.id,
        authorName: row.author.username,
        content: row.content,
      });
    }
    const newest = rows[0];
    if (newest && BigInt(newest.id) > BigInt(cursor)) next[key] = newest.id;
  }

  return { messages: fresh, cursors: next, warnings };
}

async function watchChannels(api: DiscordApi, rules: OperationRules, warnings: string[]): Promise<Channel[]> {
  const found = new Map<string, Channel>();
  const add = (channel: Channel) => {
    const place = placeOf(channel.type);
    if (place === "dm" && !rules.allow.dm) return;
    if (place === "server" && !rules.allow.servers) return;
    if (place === "thread" && !rules.allow.threads) return;
    found.set(channel.id, channel);
  };

  if (rules.channelIds.length > 0) {
    for (const id of rules.channelIds) {
      try {
        add(await api.getChannel(id));
      } catch (error) {
        warnings.push(error instanceof Error ? error.message : "Could not open a listed channel.");
      }
    }
  } else if (rules.guildId) {
    try {
      for (const channel of await api.listGuildChannels(rules.guildId)) add(channel);
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : "Could not list server channels.");
    }
  }

  if (rules.allow.threads && rules.guildId) {
    try {
      for (const thread of await api.listOpenThreads(rules.guildId)) {
        const parent = thread.parent_id ?? "";
        if (rules.channelIds.length === 0 || rules.channelIds.includes(thread.id) || rules.channelIds.includes(parent)) {
          add(thread);
        }
      }
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : "Could not list threads.");
    }
  }

  if (rules.allow.dm) {
    try {
      for (const channel of await api.listDmChannels()) add(channel);
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : "Could not list direct messages.");
    }
  }

  return [...found.values()];
}

const inboxPageSize = 100;
const inboxMaxPages = 5;

async function readSinceCursor(
  api: DiscordApi,
  channelId: string,
  cursor: string,
): Promise<{ rows: DiscordMessage[]; truncated: boolean }> {
  const pages: DiscordMessage[][] = [];
  let before: string | undefined;
  for (let page = 0; page < inboxMaxPages; page += 1) {
    const rows = await api.recentMessages(channelId, inboxPageSize, before);
    if (rows.length === 0) return { rows: pages.flat(), truncated: false };
    pages.push(rows);
    const oldest = rows[rows.length - 1];
    if (!oldest) return { rows: pages.flat(), truncated: false };
    const reached = rows.some((row) => BigInt(row.id) <= BigInt(cursor));
    if (reached || rows.length < inboxPageSize) return { rows: pages.flat(), truncated: false };
    if (page === inboxMaxPages - 1) return { rows: pages.flat(), truncated: true };
    before = oldest.id;
  }
  return { rows: [], truncated: false };
}
