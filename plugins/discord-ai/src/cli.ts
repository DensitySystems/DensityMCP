import path from "node:path";
import { fileURLToPath } from "node:url";

import { checklist, desktopConfig, inviteUrl, nextStep, runOnboard } from "./onboard.ts";
import { startMcpServer } from "./mcp.ts";
import type { RulesPatch } from "./rules.ts";
import { defaultHome, homeLayout, readRules, readSubscription, saveRules } from "./store.ts";

type FlagMap = Map<string, string[]>;

export type Parsed =
  | { command: "mcp" }
  | { command: "status" }
  | { command: "invite" }
  | { command: "print-config" }
  | { command: "help" }
  | { command: "onboard"; tokenFile?: string; org?: string; seat?: string; guildId?: string; mark?: "invited" | "cli" }
  | { command: "rules"; action: "show" | "set"; patch: RulesPatch };

export function parseCommand(argv: string[]): Parsed {
  const [command, ...rest] = argv;
  if (!command || command === "help" || command === "--help") return { command: "help" };
  const { positionals, flags } = takeFlags(rest);
  if (command === "mcp") return { command: "mcp" };
  if (command === "status") return { command: "status" };
  if (command === "invite") return { command: "invite" };
  if (command === "print-config") return { command: "print-config" };
  if (command === "onboard") {
    const mark = optional(flags, "mark");
    if (mark !== undefined && mark !== "invited" && mark !== "cli") {
      throw new Error("--mark expects invited or cli.");
    }
    return {
      command: "onboard",
      tokenFile: optional(flags, "token-file"),
      org: optional(flags, "org"),
      seat: optional(flags, "seat"),
      guildId: optional(flags, "guild"),
      mark,
    };
  }
  if (command === "rules") {
    const action = positionals[0] === "set" ? "set" : positionals[0] === "show" || positionals.length === 0 ? "show" : "";
    if (!action) throw new Error("rules expects show or set.");
    const patch = patchFromFlags(flags);
    const setting = action === "set" || hasPatch(patch);
    return { command: "rules", action: setting ? "set" : "show", patch };
  }
  throw new Error(`Unknown command ${command}. Try: discord-ai onboard`);
}

function patchFromFlags(flags: FlagMap): RulesPatch {
  const patch: RulesPatch = {};
  const org = optional(flags, "org");
  const seat = optional(flags, "seat");
  const guild = optional(flags, "guild");
  if (org !== undefined) patch.org = org;
  if (seat !== undefined) patch.seat = seat;
  if (guild !== undefined) patch.guildId = guild;
  if (flags.has("dm")) patch.dm = onOff(required(flags, "dm"), "--dm");
  if (flags.has("servers")) patch.servers = onOff(required(flags, "servers"), "--servers");
  if (flags.has("threads")) patch.threads = onOff(required(flags, "threads"), "--threads");
  if (flags.has("human-yes")) patch.humanYesOutsideOrg = onOff(required(flags, "human-yes"), "--human-yes");
  if (flags.has("channel")) patch.channelIds = flags.get("channel");
  if (flags.has("member")) patch.orgMemberIds = flags.get("member");
  if (flags.has("gate")) patch.gates = flags.get("gate");
  return patch;
}

function hasPatch(patch: RulesPatch): boolean {
  return Object.values(patch).some((value) => value !== undefined);
}

function onOff(value: string, flag: string): boolean {
  if (value === "on") return true;
  if (value === "off") return false;
  throw new Error(`${flag} expects on or off.`);
}

function optional(flags: FlagMap, key: string): string | undefined {
  const values = flags.get(key);
  if (!values || values.length === 0) return undefined;
  if (values.length > 1) throw new Error(`--${key} was given more than once.`);
  return values[0];
}

function required(flags: FlagMap, key: string): string {
  const value = optional(flags, key);
  if (value === undefined) throw new Error(`Missing value for --${key}`);
  return value;
}

function takeFlags(args: string[]): { positionals: string[]; flags: FlagMap } {
  const flags: FlagMap = new Map();
  const positionals: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";
    if (!arg.startsWith("--")) {
      positionals.push(arg);
      continue;
    }
    const key = arg.slice(2);
    const value = args[index + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`Missing value for --${key}`);
    }
    index += 1;
    const list = flags.get(key) ?? [];
    list.push(value);
    flags.set(key, list);
  }
  return { positionals, flags };
}

export function cliPath(): string {
  const here = fileURLToPath(import.meta.url);
  if (here.endsWith(`${path.sep}dist${path.sep}cli.js`)) return here;
  return path.resolve(path.dirname(here), "../dist/cli.js");
}

const helpText = `discord-ai onboards an AI subscription to Discord. The desktop CLI is the engine.

1. Save the bot token in a mode 600 file and turn on Message Content Intent.
   discord-ai onboard --token-file ~/.discord-ai/token --org "Your Org" --seat desk
2. Open the invite URL it prints and add the bot to the server.
   discord-ai onboard --mark invited
3. Org and seat rules are written in step 1 when you pass --org and --seat.
   discord-ai rules show
4. Add the connector to the desktop CLI.
   discord-ai print-config
   discord-ai onboard --mark cli

The bot can send direct messages, answer in servers, and answer in threads, inside those rules.
`;

async function main(argv: string[]): Promise<void> {
  const parsed = parseCommand(argv);
  const home = defaultHome();
  if (parsed.command === "help") {
    process.stdout.write(helpText);
    return;
  }
  if (parsed.command === "mcp") {
    await startMcpServer(home);
    return;
  }
  if (parsed.command === "print-config") {
    process.stdout.write(`${desktopConfig(cliPath())}\n`);
    return;
  }
  if (parsed.command === "status" || parsed.command === "invite") {
    const layout = homeLayout(home);
    const subscription = readSubscription(layout.subscriptionFile);
    const rules = readRules(layout.rulesFile);
    const steps = checklist(subscription, rules);
    if (parsed.command === "invite") {
      if (!subscription?.botUserId) {
        throw new Error("Finish step 1 first so the invite URL can use the bot id.");
      }
      process.stdout.write(`${inviteUrl(subscription.botUserId)}\n`);
      return;
    }
    const next = nextStep(steps);
    const lines = [
      "AI subscription",
      "engine: desktop CLI",
      `org: ${rules?.org || subscription?.org || "(not set)"}`,
      `seat: ${rules?.seat || subscription?.seat || "(not set)"}`,
      `bot: ${subscription?.botUsername || "(not connected)"}`,
      ...steps.map((step) => `${step.n}. ${step.name}: ${step.done ? "done" : "not done"}. ${step.detail}`),
      next ? `Next: ${next.n}. ${next.name}` : "Onboarding is complete.",
    ];
    process.stdout.write(`${lines.join("\n")}\n`);
    return;
  }
  if (parsed.command === "onboard") {
    const report = await runOnboard({
      home,
      tokenFile: parsed.tokenFile,
      org: parsed.org,
      seat: parsed.seat,
      guildId: parsed.guildId,
      mark: parsed.mark,
    });
    const next = nextStep(report.steps);
    const lines = report.steps.map((step) => `${step.n}. ${step.name}: ${step.done ? "done" : "not done"}. ${step.detail}`);
    if (report.invite && !report.subscription.steps.invited) {
      lines.push("", "Invite URL", report.invite);
    }
    if (!report.subscription.steps.cli) {
      lines.push("", desktopConfig(cliPath()));
    }
    if (next) lines.push("", `Next: ${next.n}. ${next.name}`);
    process.stdout.write(`${lines.join("\n")}\n`);
    return;
  }
  if (parsed.action === "show") {
    const rules = readRules(homeLayout(home).rulesFile);
    process.stdout.write(`${JSON.stringify(rules ?? { ready: false }, null, 2)}\n`);
    return;
  }
  const rules = saveRules(home, parsed.patch);
  process.stdout.write(`${JSON.stringify(rules, null, 2)}\n`);
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "discord-ai failed";
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  });
}
