import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { applyRulesPatch, parseStoredRules, type OperationRules, type RulesPatch, RuleError } from "./rules.ts";

export type Subscription = {
  engine: "desktop-cli";
  org: string;
  seat: string;
  guildId: string;
  botUserId: string;
  botUsername: string;
  tokenFile: string;
  activeTemplateId?: string;
  steps: {
    token: boolean;
    invited: boolean;
    rules: boolean;
    cli: boolean;
  };
};

export type HomeLayout = {
  root: string;
  tokenFile: string;
  subscriptionFile: string;
  rulesFile: string;
  cursorFile: string;
  templatesFile: string;
};

export function defaultHome(): string {
  const override = process.env.DENSITYMCP_HOME || process.env.DISCORD_AI_HOME;
  if (override && override.trim()) return override;
  const next = path.join(os.homedir(), ".densitymcp");
  const previous = path.join(os.homedir(), ".discord-ai");
  if (!existsSync(next) && existsSync(previous)) return previous;
  return next;
}

export function homeLayout(root: string): HomeLayout {
  return {
    root,
    tokenFile: path.join(root, "token"),
    subscriptionFile: path.join(root, "subscription.json"),
    rulesFile: path.join(root, "rules.json"),
    cursorFile: path.join(root, "cursors.json"),
    templatesFile: path.join(root, "templates.json"),
  };
}

export function readToken(file: string): string {
  let mode = 0;
  let raw = "";
  try {
    mode = statSync(file).mode;
    raw = readFileSync(file, "utf8");
  } catch {
    throw new RuleError("The bot token file is missing. Create it in step 1, mode 600, and run onboard again.");
  }
  if ((mode & 0o077) !== 0) {
    throw new RuleError(`The token file is readable by other accounts. Run: chmod 600 ${file}`);
  }
  const token = raw.trim();
  if (!token || /\s/.test(token)) {
    throw new RuleError("The token file is empty or has extra lines. Put only the bot token in that file.");
  }
  return token;
}

export function readSubscription(file: string): Subscription | null {
  return readJson<Subscription>(file);
}

export function writeSubscription(file: string, subscription: Subscription): void {
  writeJson(file, subscription);
}

export function readRules(file: string): OperationRules | null {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return null;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    throw new RuleError("rules.json is not valid JSON. Fix the file or set the rules again.");
  }
  return parseStoredRules(raw);
}

export function writeRules(file: string, rules: OperationRules): void {
  writeJson(file, rules);
}

export function readCursors(file: string): Record<string, string> {
  return readJson<Record<string, string>>(file) ?? {};
}

export function writeCursors(file: string, cursors: Record<string, string>): void {
  writeJson(file, cursors);
}

export function saveRules(root: string, patch: RulesPatch): OperationRules {
  const layout = homeLayout(root);
  const next = applyRulesPatch(readRules(layout.rulesFile), patch);
  writeRules(layout.rulesFile, next);
  const existing = readSubscription(layout.subscriptionFile);
  if (existing) {
    writeSubscription(layout.subscriptionFile, {
      ...existing,
      org: next.org,
      seat: next.seat,
      guildId: next.guildId,
      steps: { ...existing.steps, rules: true },
    });
  }
  return next;
}

export function readStoreJson<T>(file: string): T | null {
  return readJson<T>(file);
}

export function writeStoreJson(file: string, value: unknown): void {
  writeJson(file, value);
}

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

function writeJson(file: string, value: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  chmodSync(temporary, 0o600);
  renameSync(temporary, file);
  chmodSync(file, 0o600);
}
