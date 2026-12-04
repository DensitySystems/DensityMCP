import { threadName } from "./ids.ts";
import type { Channel } from "./policy.ts";
import { productVersion } from "./version.ts";

export class DiscordHttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "DiscordHttpError";
    this.status = status;
  }
}

export type BotUser = { id: string; username: string };

export type DiscordMessage = {
  id: string;
  channel_id: string;
  content: string;
  author: { id: string; username: string; bot?: boolean };
};

export interface DiscordApi {
  me(): Promise<BotUser>;
  getChannel(id: string): Promise<Channel>;
  listGuildChannels(guildId: string): Promise<Channel[]>;
  listOpenThreads(guildId: string): Promise<Channel[]>;
  listDmChannels(): Promise<Channel[]>;
  recentMessages(channelId: string, limit: number, before?: string): Promise<DiscordMessage[]>;
  send(channelId: string, content: string, replyTo?: string): Promise<DiscordMessage>;
  openDm(userId: string): Promise<Channel>;
  threadFromMessage(channelId: string, messageId: string, name: string): Promise<Channel>;
  startThread(channelId: string, name: string): Promise<Channel>;
}

const API = "https://discord.com/api/v10";

export function publicDiscordStatus(status: number): string {
  if (status === 401) {
    return "Discord rejected the bot token. Reset the token, save the file, and run onboard again.";
  }
  if (status === 403) {
    return "Discord refused this action. Check the bot's channel permissions and the invite.";
  }
  if (status === 404) {
    return "Discord could not find that channel, message, or user.";
  }
  if (status === 429) {
    return "Discord asked for a short wait. Try the same action again.";
  }
  if (status === 0) {
    return "Could not reach Discord.";
  }
  return `Discord returned status ${status}.`;
}

type FetchImpl = typeof fetch;

export function createDiscordApi(token: string, fetchImpl: FetchImpl = fetch): DiscordApi {
  async function request(method: string, path: string, body?: unknown): Promise<unknown> {
    let response: Response;
    try {
      response = await fetchImpl(API + path, {
        method,
        headers: {
          Authorization: `Bot ${token}`,
          "Content-Type": "application/json",
          "User-Agent": `densitymcp/${productVersion()}`,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new DiscordHttpError(0, publicDiscordStatus(0));
    }
    const text = await response.text();
    if (!response.ok) {
      throw new DiscordHttpError(response.status, publicDiscordStatus(response.status));
    }
    if (!text) return {};
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new DiscordHttpError(response.status, "Discord returned a response that was not JSON.");
    }
  }

  return {
    async me() {
      return asBot(await request("GET", "/users/@me"));
    },
    async getChannel(id) {
      return asChannel(await request("GET", `/channels/${encodeURIComponent(id)}`));
    },
    async listGuildChannels(guildId) {
      const rows = await request("GET", `/guilds/${encodeURIComponent(guildId)}/channels`);
      return asList(rows).map(asChannel);
    },
    async listOpenThreads(guildId) {
      const payload = await request("GET", `/guilds/${encodeURIComponent(guildId)}/threads/active`);
      const threads = payload && typeof payload === "object" && "threads" in payload ? payload.threads : [];
      return asList(threads).map(asChannel);
    },
    async listDmChannels() {
      const rows = await request("GET", "/users/@me/channels");
      return asList(rows).map(asChannel).filter((channel) => channel.type === 1);
    },
    async recentMessages(channelId, limit, before) {
      const bounded = Math.min(100, Math.max(1, limit));
      const query = new URLSearchParams({ limit: String(bounded) });
      if (before) query.set("before", before);
      const rows = await request("GET", `/channels/${encodeURIComponent(channelId)}/messages?${query}`);
      return asList(rows).map((row) => asMessage(row, channelId));
    },
    async send(channelId, content, replyTo) {
      const body: Record<string, unknown> = {
        content,
        allowed_mentions: { parse: ["users"] },
      };
      if (replyTo) {
        body.message_reference = { message_id: replyTo };
      }
      const sent = await request("POST", `/channels/${encodeURIComponent(channelId)}/messages`, body);
      return asMessage(sent, channelId);
    },
    async openDm(userId) {
      return asChannel(await request("POST", "/users/@me/channels", { recipient_id: userId }));
    },
    async threadFromMessage(channelId, messageId, name) {
      return asChannel(
        await request(
          "POST",
          `/channels/${encodeURIComponent(channelId)}/messages/${encodeURIComponent(messageId)}/threads`,
          { name: threadName(name), auto_archive_duration: 1440 },
        ),
      );
    },
    async startThread(channelId, name) {
      return asChannel(
        await request("POST", `/channels/${encodeURIComponent(channelId)}/threads`, {
          name: threadName(name),
          type: 11,
          auto_archive_duration: 1440,
        }),
      );
    },
  };
}

function asList(value: unknown): unknown[] {
  if (!Array.isArray(value)) {
    throw new DiscordHttpError(502, "Discord returned an unexpected list.");
  }
  return value;
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object") {
    throw new DiscordHttpError(502, `Discord returned an unexpected ${label}.`);
  }
  return value as Record<string, unknown>;
}

function asBot(value: unknown): BotUser {
  const row = asRecord(value, "user");
  if (typeof row.id !== "string" || typeof row.username !== "string") {
    throw new DiscordHttpError(502, "Discord returned an unexpected user.");
  }
  return { id: row.id, username: row.username };
}

export function asChannel(value: unknown): Channel {
  const row = asRecord(value, "channel");
  if (typeof row.id !== "string" || typeof row.type !== "number") {
    throw new DiscordHttpError(502, "Discord returned an unexpected channel.");
  }
  return {
    id: row.id,
    type: row.type,
    name: typeof row.name === "string" ? row.name : undefined,
    parent_id: typeof row.parent_id === "string" ? row.parent_id : null,
    recipientIds: recipientIds(row),
  };
}

function recipientIds(row: Record<string, unknown>): string[] {
  if (!Array.isArray(row.recipients)) return [];
  const ids: string[] = [];
  for (const item of row.recipients) {
    if (!item || typeof item !== "object" || !("id" in item)) continue;
    const id = (item as { id: unknown }).id;
    if (typeof id === "string" && /^\d{17,20}$/.test(id)) ids.push(id);
  }
  return ids;
}

function asMessage(value: unknown, channelId: string): DiscordMessage {
  const row = asRecord(value, "message");
  const author = asRecord(row.author, "author");
  if (typeof row.id !== "string" || typeof author.id !== "string") {
    throw new DiscordHttpError(502, "Discord returned an unexpected message.");
  }
  return {
    id: row.id,
    channel_id: typeof row.channel_id === "string" ? row.channel_id : channelId,
    content: typeof row.content === "string" ? row.content : "",
    author: {
      id: author.id,
      username: typeof author.username === "string" ? author.username : "",
      bot: author.bot === true,
    },
  };
}
