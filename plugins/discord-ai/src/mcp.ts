import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { collectInbox, openThread, pmUser, readHistory, reply, say } from "./actions.ts";
import { createDiscordApi, DiscordHttpError, type DiscordApi } from "./discord.ts";
import { checklist, nextStep, runOnboard } from "./onboard.ts";
import { snowflakePattern } from "./ids.ts";
import { RuleError } from "./rules.ts";
import {
  defaultHome,
  homeLayout,
  readCursors,
  readRules,
  readSubscription,
  readToken,
  saveRules,
  writeCursors,
} from "./store.ts";

const snowflake = z.string().regex(snowflakePattern, "must be a Discord snowflake");

export type ServerOptions = {
  home: string;
  api?: DiscordApi;
  secret?: string | null;
};

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

function text(payload: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
}

function redact(value: string, secret: string | null): string {
  if (!secret) return value;
  return value.split(secret).join("[token]");
}

function failure(error: unknown, secret: string | null): ToolResult {
  const exposed = error instanceof RuleError || error instanceof DiscordHttpError
    ? error.message
    : "The connector hit an unexpected error.";
  if (!(error instanceof RuleError) && !(error instanceof DiscordHttpError)) {
    const detail = error instanceof Error ? error.message : "unknown error";
    process.stderr.write(`discord-ai: ${redact(detail, secret)}\n`);
  }
  return { isError: true, content: [{ type: "text", text: redact(exposed, secret) }] };
}

function loadApi(options: ServerOptions): { api: DiscordApi; secret: string | null } {
  if (options.api) {
    return { api: options.api, secret: options.secret ?? null };
  }
  const layout = homeLayout(options.home);
  const subscription = readSubscription(layout.subscriptionFile);
  const token = readToken(subscription?.tokenFile || layout.tokenFile);
  return { api: createDiscordApi(token), secret: token };
}

export function createDiscordAiServer(options: ServerOptions): McpServer {
  const server = new McpServer({ name: "discord-ai", version: "0.1.0" });

  server.registerTool(
    "subscription_status",
    {
      title: "AI subscription status",
      description: "Show the four onboarding steps, the org, the seat, and the bot name. Does not reveal the token.",
      annotations: {
        title: "AI subscription status",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () => {
      try {
        const layout = homeLayout(options.home);
        const subscription = readSubscription(layout.subscriptionFile);
        const rules = readRules(layout.rulesFile);
        const steps = checklist(subscription, rules);
        return text({
          engine: "desktop-cli",
          org: rules?.org || subscription?.org || "",
          seat: rules?.seat || subscription?.seat || "",
          bot: subscription?.botUsername || "",
          gates: rules?.gates ?? [],
          allow: rules?.allow ?? null,
          steps,
          next: nextStep(steps),
        });
      } catch (error) {
        return failure(error, options.secret ?? null);
      }
    },
  );

  server.registerTool(
    "subscription_mark",
    {
      title: "Mark an onboarding step",
      description: "Mark the invite step or the desktop CLI step done. Does not accept a token.",
      inputSchema: {
        step: z.enum(["invited", "cli"]).describe("Which step is done."),
      },
      annotations: {
        title: "Mark an onboarding step",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ step }) => {
      try {
        const report = await runOnboard({ home: options.home, mark: step });
        return text({ steps: report.steps, next: nextStep(report.steps), invite: report.invite });
      } catch (error) {
        return failure(error, options.secret ?? null);
      }
    },
  );

  server.registerTool(
    "rules_show",
    {
      title: "Show org and seat rules",
      description: "Show the rules of operation for this org and seat. Read this before sending.",
      annotations: {
        title: "Show org and seat rules",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () => {
      try {
        const rules = readRules(homeLayout(options.home).rulesFile);
        if (!rules) {
          return text({ ready: false, detail: "Name the org and the seat." });
        }
        return text({ ready: true, rules });
      } catch (error) {
        return failure(error, options.secret ?? null);
      }
    },
  );

  server.registerTool(
    "rules_set",
    {
      title: "Set org and seat rules",
      description: "Set the org, the seat, where the bot may speak, who is in the org, and the written gates. Omitted fields stay as they are.",
      inputSchema: {
        org: z.string().optional().describe("Org name."),
        seat: z.string().optional().describe("Seat name."),
        guild_id: snowflake.optional().describe("Server id."),
        dm: z.boolean().optional().describe("Allow direct messages."),
        servers: z.boolean().optional().describe("Allow server channels."),
        threads: z.boolean().optional().describe("Allow threads."),
        human_yes_outside_org: z.boolean().optional().describe("Require a human yes before messaging someone outside the org."),
        channel_ids: z.array(snowflake).optional().describe("Replace the channel allowlist. Empty means every channel the bot can see."),
        org_member_ids: z.array(snowflake).optional().describe("Replace the org member ids."),
        gates: z.array(z.string()).optional().describe("Replace the written rules."),
      },
      annotations: {
        title: "Set org and seat rules",
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (patch) => {
      try {
        const rules = saveRules(options.home, {
          org: patch.org,
          seat: patch.seat,
          guildId: patch.guild_id,
          dm: patch.dm,
          servers: patch.servers,
          threads: patch.threads,
          humanYesOutsideOrg: patch.human_yes_outside_org,
          channelIds: patch.channel_ids,
          orgMemberIds: patch.org_member_ids,
          gates: patch.gates,
        });
        return text({ ready: true, rules });
      } catch (error) {
        return failure(error, options.secret ?? null);
      }
    },
  );

  server.registerTool(
    "discord_pm",
    {
      title: "Send a direct message",
      description: "Open a direct message with a user and send one message. Refuses when direct messages are off, when the text contains the token, or when a person outside the org lacks a human yes.",
      inputSchema: {
        user_id: snowflake.describe("Recipient user id."),
        content: z.string().describe("Message text. SILENCE sends nothing."),
        human_yes: z.boolean().optional().describe("True only after a person confirmed a message to someone outside the org."),
      },
      annotations: {
        title: "Send a direct message",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async ({ user_id, content, human_yes }) => {
      const loaded = safeLoad(options);
      if ("error" in loaded) return loaded.error;
      try {
        const result = await pmUser(
          { api: loaded.api, rules: readRules(homeLayout(options.home).rulesFile), secret: loaded.secret },
          { userId: user_id, content, humanYes: human_yes ?? false },
        );
        return text(result);
      } catch (error) {
        return failure(error, loaded.secret);
      }
    },
  );

  server.registerTool(
    "discord_say",
    {
      title: "Speak in a channel or thread",
      description: "Post in a server channel, a thread, or an existing direct-message channel. The channel id decides which. Threads stay in the thread.",
      inputSchema: {
        channel_id: snowflake.describe("Server channel, thread, or direct-message channel id."),
        content: z.string().describe("Message text. SILENCE sends nothing."),
        user_id: snowflake.optional().describe("Set when the message is aimed at one person outside the channel."),
        human_yes: z.boolean().optional().describe("True only after a person confirmed a message to someone outside the org."),
      },
      annotations: {
        title: "Speak in a channel or thread",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async ({ channel_id, content, user_id, human_yes }) => {
      const loaded = safeLoad(options);
      if ("error" in loaded) return loaded.error;
      try {
        const result = await say(
          { api: loaded.api, rules: readRules(homeLayout(options.home).rulesFile), secret: loaded.secret },
          { channelId: channel_id, content, userId: user_id, humanYes: human_yes ?? false },
        );
        return text(result);
      } catch (error) {
        return failure(error, loaded.secret);
      }
    },
  );

  server.registerTool(
    "discord_reply",
    {
      title: "Reply in a server or thread",
      description: "Reply to a message in the same channel. Set thread true to open a thread on a server message and answer there. A channel that is already a thread gets the reply inside that thread.",
      inputSchema: {
        channel_id: snowflake.describe("Channel or thread id of the message."),
        message_id: snowflake.describe("Message to reply to."),
        content: z.string().describe("Reply text. SILENCE sends nothing."),
        thread: z.boolean().optional().describe("Open a thread on a server message and put the reply there."),
        thread_name: z.string().optional().describe("Thread title. Defaults to the start of the reply."),
        user_id: snowflake.optional(),
        human_yes: z.boolean().optional(),
      },
      annotations: {
        title: "Reply in a server or thread",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async ({ channel_id, message_id, content, thread, thread_name, user_id, human_yes }) => {
      const loaded = safeLoad(options);
      if ("error" in loaded) return loaded.error;
      try {
        const result = await reply(
          { api: loaded.api, rules: readRules(homeLayout(options.home).rulesFile), secret: loaded.secret },
          {
            channelId: channel_id,
            messageId: message_id,
            content,
            thread: thread ?? false,
            threadName: thread_name,
            userId: user_id,
            humanYes: human_yes ?? false,
          },
        );
        return text(result);
      } catch (error) {
        return failure(error, loaded.secret);
      }
    },
  );

  server.registerTool(
    "discord_thread",
    {
      title: "Open a thread and speak",
      description: "Start a thread in a server channel, or from a message, and post the first line in that thread.",
      inputSchema: {
        channel_id: snowflake.describe("Parent server channel id."),
        name: z.string().min(1).max(100).describe("Thread title."),
        content: z.string().describe("First message. SILENCE opens the thread without a message."),
        message_id: snowflake.optional().describe("Start the thread from this message."),
      },
      annotations: {
        title: "Open a thread and speak",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async ({ channel_id, name, content, message_id }) => {
      const loaded = safeLoad(options);
      if ("error" in loaded) return loaded.error;
      try {
        const result = await openThread(
          { api: loaded.api, rules: readRules(homeLayout(options.home).rulesFile), secret: loaded.secret },
          { channelId: channel_id, name, content, messageId: message_id },
        );
        return text(result);
      } catch (error) {
        return failure(error, loaded.secret);
      }
    },
  );

  server.registerTool(
    "discord_history",
    {
      title: "Read a channel or thread",
      description: "Read recent messages from a server channel, a thread, or a direct message the rules allow.",
      inputSchema: {
        channel_id: snowflake,
        limit: z.number().int().min(1).max(50).optional().describe("How many messages. Default 15."),
      },
      annotations: {
        title: "Read a channel or thread",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ channel_id, limit }) => {
      const loaded = safeLoad(options);
      if ("error" in loaded) return loaded.error;
      try {
        const result = await readHistory(
          { api: loaded.api, rules: readRules(homeLayout(options.home).rulesFile), secret: loaded.secret },
          { channelId: channel_id, limit: limit ?? 15 },
        );
        return text(result);
      } catch (error) {
        return failure(error, loaded.secret);
      }
    },
  );

  server.registerTool(
    "discord_inbox",
    {
      title: "List new messages",
      description: "Return messages the bot has not seen yet in the server, its threads, and direct messages the rules allow. The first call marks the current tip and returns nothing. Answer each item in the same place.",
      annotations: {
        title: "List new messages",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async () => {
      const loaded = safeLoad(options);
      if ("error" in loaded) return loaded.error;
      try {
        const layout = homeLayout(options.home);
        const subscription = readSubscription(layout.subscriptionFile);
        const botUserId = subscription?.botUserId || "0";
        const result = await collectInbox(
          {
            api: loaded.api,
            rules: readRules(layout.rulesFile),
            secret: loaded.secret,
            botUserId,
          },
          readCursors(layout.cursorFile),
        );
        writeCursors(layout.cursorFile, result.cursors);
        return text({
          messages: result.messages,
          warnings: result.warnings,
          hint: "Answer a server or thread item with discord_say or discord_reply. Answer a direct message with discord_pm.",
        });
      } catch (error) {
        return failure(error, loaded.secret);
      }
    },
  );

  return server;
}

function safeLoad(options: ServerOptions): { api: DiscordApi; secret: string | null } | { error: ToolResult } {
  try {
    return loadApi(options);
  } catch (error) {
    return { error: failure(error, options.secret ?? null) };
  }
}

export async function startMcpServer(home = process.env.DISCORD_AI_HOME): Promise<void> {
  const root = home && home.trim() ? home : defaultHome();
  const server = createDiscordAiServer({ home: root });
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
