import path from "node:path";
import { fileURLToPath } from "node:url";

import { checklist, desktopConfig, inviteUrl, nextStep, runOnboard } from "./onboard.ts";
import { startMcpServer } from "./mcp.ts";
import type { RulesPatch } from "./rules.ts";
import { defaultHome, homeLayout, readRules, readSubscription, saveRules } from "./store.ts";
import { addTemplateToServer, createTemplate, listTemplates, templateView } from "./templates.ts";
import { productVersion } from "./version.ts";

type FlagMap = Map<string, string[]>;

export type Parsed =
  | { command: "mcp" }
  | { command: "status" }
  | { command: "invite" }
  | { command: "print-config" }
  | { command: "help" }
  | { command: "onboard"; tokenFile?: string; org?: string; seat?: string; guildId?: string; mark?: "invited" | "cli" }
  | { command: "rules"; action: "show" | "set"; patch: RulesPatch }
  | { command: "template"; action: "list" }
  | { command: "template"; action: "create"; name: string; org: string; seat: string; summary?: string }
  | { command: "template"; action: "add"; id: string; tokenFile?: string; guildId: string };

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
  if (command === "template") {
    const action = positionals[0] ?? "list";
    if (action === "list") return { command: "template", action: "list" };
    if (action === "create") {
      const name = optional(flags, "name");
      const org = optional(flags, "org");
      const seat = optional(flags, "seat");
      if (!name || !org || !seat) {
        throw new Error("template create needs --name, --org, and --seat.");
      }
      return { command: "template", action: "create", name, org, seat, summary: optional(flags, "summary") };
    }
    if (action === "add") {
      const id = optional(flags, "id");
      const guildId = optional(flags, "guild");
      if (!id || !guildId) {
        throw new Error("template add needs --id and --guild.");
      }
      return { command: "template", action: "add", id, guildId, tokenFile: optional(flags, "token-file") };
    }
    throw new Error("template expects list, create, or add.");
  }
  throw new Error("Unknown command. Try: densitymcp onboard");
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

const helpText = `DensityMCP onboards an AI subscription to Discord. The desktop CLI is the engine.

1. Save the bot token in a mode 600 file and turn on Message Content Intent.
   densitymcp onboard --token-file ~/.densitymcp/token --org "Your Org" --seat desk
2. Open the invite URL it prints and add the bot to the server.
   densitymcp onboard --mark invited
3. Org and seat rules are written in step 1 when you pass --org and --seat.
   densitymcp rules show
4. Add the connector to the desktop CLI.
   densitymcp print-config
   densitymcp onboard --mark cli

Bot templates stay in DensityMCP. Discord still creates the application in the Developer Portal.
   densitymcp template create --name "Front desk" --org "Your Org" --seat desk
   densitymcp template add --id front-desk --token-file ~/.densitymcp/token --guild <server id>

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
      `DensityMCP ${productVersion()}`,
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
  if (parsed.command === "template") {
    if (parsed.action === "list") {
      const templates = listTemplates(home).map(templateView);
      process.stdout.write(`${JSON.stringify({ templates }, null, 2)}\n`);
      return;
    }
    if (parsed.action === "create") {
      const template = createTemplate(home, parsed);
      process.stdout.write(`${JSON.stringify(templateView(template), null, 2)}\n`);
      return;
    }
    const added = await addTemplateToServer({
      home,
      id: parsed.id,
      guildId: parsed.guildId,
      tokenFile: parsed.tokenFile,
    });
    process.stdout.write(`${JSON.stringify({ template: added.view, invite: added.invite }, null, 2)}\n`);
    return;
  }
  if (parsed.command !== "rules") return;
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
    const message = error instanceof Error ? error.message : "densitymcp failed";
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  });
}
