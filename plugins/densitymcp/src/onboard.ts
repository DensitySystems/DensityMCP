import path from "node:path";

import { createDiscordApi, type DiscordApi } from "./discord.ts";
import { defaultRules, RuleError } from "./rules.ts";
import {
  homeLayout,
  readRules,
  readSubscription,
  readToken,
  writeRules,
  writeSubscription,
  type Subscription,
} from "./store.ts";
import type { OperationRules } from "./rules.ts";

export const invitePermissions = "309237730368";

export function inviteUrl(
  applicationId: string,
  options: { permissions?: string; guildId?: string } = {},
): string {
  const params = new URLSearchParams({
    client_id: applicationId,
    scope: "bot applications.commands",
    permissions: options.permissions ?? invitePermissions,
  });
  if (options.guildId) {
    params.set("guild_id", options.guildId);
    params.set("disable_guild_select", "true");
  }
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

export type StepState = {
  n: number;
  name: string;
  done: boolean;
  detail: string;
};

export function checklist(subscription: Subscription | null, rules: OperationRules | null): StepState[] {
  const tokenDone = Boolean(subscription?.steps.token && subscription.botUserId);
  const rulesDone = Boolean(rules?.org && rules.seat);
  return [
    {
      n: 1,
      name: "Token",
      done: tokenDone,
      detail: tokenDone
        ? `Token file is saved. The bot is ${subscription?.botUsername}.`
        : "Create a Discord application, put the bot token in a mode 600 file, and turn on Message Content Intent.",
    },
    {
      n: 2,
      name: "Invite",
      done: Boolean(subscription?.steps.invited),
      detail: subscription?.steps.invited
        ? "The bot has been added to the server."
        : "Open the invite URL and add the bot to the server.",
    },
    {
      n: 3,
      name: "Rules",
      done: rulesDone,
      detail: rulesDone
        ? `Org ${rules?.org}, seat ${rules?.seat}.`
        : "Name the org and the seat. Those rules are what the AI subscription follows.",
    },
    {
      n: 4,
      name: "Desktop CLI",
      done: Boolean(subscription?.steps.cli),
      detail: subscription?.steps.cli
        ? "The desktop CLI is running this connector."
        : "Add the MCP server to the desktop CLI, then mark this step done.",
    },
  ];
}

export function nextStep(steps: StepState[]): StepState | null {
  return steps.find((step) => !step.done) ?? null;
}

export function desktopConfig(cliPath: string): string {
  const cursor = {
    mcpServers: {
      densitymcp: {
        command: "node",
        args: [cliPath, "mcp"],
      },
    },
  };
  return [
    "Grok",
    `grok mcp add densitymcp -- node ${cliPath} mcp`,
    "",
    "Claude Code",
    `claude mcp add densitymcp -- node ${cliPath} mcp`,
    "",
    "Cursor .cursor/mcp.json",
    JSON.stringify(cursor, null, 2),
  ].join("\n");
}

export type OnboardRequest = {
  home: string;
  tokenFile?: string;
  org?: string;
  seat?: string;
  guildId?: string;
  mark?: "invited" | "cli";
  api?: DiscordApi;
};

export async function runOnboard(request: OnboardRequest): Promise<{
  subscription: Subscription;
  rules: OperationRules | null;
  steps: StepState[];
  invite: string;
}> {
  const layout = homeLayout(request.home);
  let subscription = readSubscription(layout.subscriptionFile);

  if (request.mark) {
    if (!subscription?.steps.token) {
      throw new RuleError("Finish step 1 before marking a later step. Save the token file and run onboard.");
    }
    subscription = {
      ...subscription,
      steps: {
        ...subscription.steps,
        invited: request.mark === "invited" ? true : subscription.steps.invited,
        cli: request.mark === "cli" ? true : subscription.steps.cli,
      },
    };
    writeSubscription(layout.subscriptionFile, subscription);
  }

  if (request.tokenFile) {
    const tokenFile = path.resolve(request.tokenFile);
    const token = readToken(tokenFile);
    const api = request.api ?? createDiscordApi(token);
    const bot = await api.me();
    const previous = subscription;
    subscription = {
      engine: "desktop-cli",
      org: request.org?.trim() || previous?.org || "",
      seat: request.seat?.trim() || previous?.seat || "",
      guildId: request.guildId?.trim() || previous?.guildId || "",
      botUserId: bot.id,
      botUsername: bot.username,
      tokenFile,
      steps: {
        token: true,
        invited: previous?.steps.invited ?? false,
        rules: previous?.steps.rules ?? false,
        cli: previous?.steps.cli ?? false,
      },
    };
    writeSubscription(layout.subscriptionFile, subscription);
  }

  if (!subscription) {
    throw new RuleError("Step 1 still needs a token file. Run: densitymcp onboard --token-file ~/.densitymcp/token --org \"Your Org\" --seat desk");
  }

  let rules = readRules(layout.rulesFile);
  if (request.org?.trim() && request.seat?.trim()) {
    const guildId = request.guildId?.trim() || rules?.guildId || subscription.guildId || "";
    rules = {
      ...(rules ?? defaultRules(request.org.trim(), request.seat.trim(), guildId)),
      org: request.org.trim(),
      seat: request.seat.trim(),
      guildId,
      engine: "desktop-cli",
    };
    writeRules(layout.rulesFile, rules);
    subscription = {
      ...subscription,
      org: rules.org,
      seat: rules.seat,
      guildId: rules.guildId,
      steps: { ...subscription.steps, rules: true },
    };
    writeSubscription(layout.subscriptionFile, subscription);
  }

  const steps = checklist(subscription, rules);
  const invite = subscription.botUserId ? inviteUrl(subscription.botUserId) : "";
  return { subscription, rules, steps, invite };
}
