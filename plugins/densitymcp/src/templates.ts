import path from "node:path";

import { createDiscordApi, type DiscordApi } from "./discord.ts";
import { invitePermissions, inviteUrl } from "./onboard.ts";
import { assertSnowflake } from "./ids.ts";
import { defaultGates, defaultRules, RuleError, type OperationRules } from "./rules.ts";
import {
  homeLayout,
  readRules,
  readStoreJson,
  readSubscription,
  readToken,
  writeRules,
  writeStoreJson,
  writeSubscription,
  type Subscription,
} from "./store.ts";

export type BotTemplate = {
  id: string;
  name: string;
  summary: string;
  org: string;
  seat: string;
  allow: {
    dm: boolean;
    servers: boolean;
    threads: boolean;
  };
  humanYesOutsideOrg: boolean;
  gates: string[];
  channelIds: string[];
  orgMemberIds: string[];
  permissions: string;
  tokenFile: string;
  botUserId: string;
  botUsername: string;
  guildIds: string[];
};

export type TemplateView = {
  id: string;
  name: string;
  summary: string;
  org: string;
  seat: string;
  allow: BotTemplate["allow"];
  humanYesOutsideOrg: boolean;
  gates: string[];
  permissions: string;
  botUserId: string;
  botUsername: string;
  guildIds: string[];
  tokenBound: boolean;
};

const maxTemplates = 30;

export function templateSlug(name: string): string {
  const id = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  if (!id) {
    throw new RuleError("The template needs a name with a letter or a number.");
  }
  return id;
}

export function templateView(template: BotTemplate): TemplateView {
  return {
    id: template.id,
    name: template.name,
    summary: template.summary,
    org: template.org,
    seat: template.seat,
    allow: template.allow,
    humanYesOutsideOrg: template.humanYesOutsideOrg,
    gates: template.gates,
    permissions: template.permissions,
    botUserId: template.botUserId,
    botUsername: template.botUsername,
    guildIds: template.guildIds,
    tokenBound: Boolean(template.tokenFile),
  };
}

export function listTemplates(home: string): BotTemplate[] {
  const file = homeLayout(home).templatesFile;
  const rows = readStoreJson<BotTemplate[]>(file);
  return Array.isArray(rows) ? rows : [];
}

export function findTemplate(home: string, id: string): BotTemplate {
  const found = listTemplates(home).find((template) => template.id === id);
  if (!found) {
    throw new RuleError(`No bot template named ${id}. Create one with template create.`);
  }
  return found;
}

export function createTemplate(
  home: string,
  input: { name: string; org: string; seat: string; summary?: string },
): BotTemplate {
  const existing = listTemplates(home);
  if (existing.length >= maxTemplates) {
    throw new RuleError(`DensityMCP keeps at most ${maxTemplates} bot templates.`);
  }
  const id = templateSlug(input.name);
  if (existing.some((template) => template.id === id)) {
    throw new RuleError(`A bot template named ${id} already exists.`);
  }
  const org = input.org.trim();
  const seat = input.seat.trim();
  if (!org || !seat) {
    throw new RuleError("Name the org and the seat for this bot template.");
  }
  const base = defaultRules(org, seat);
  const template: BotTemplate = {
    id,
    name: input.name.trim(),
    summary: (input.summary ?? "").trim().slice(0, 200),
    org,
    seat,
    allow: base.allow,
    humanYesOutsideOrg: base.humanYesOutsideOrg,
    gates: [...defaultGates],
    channelIds: [],
    orgMemberIds: [],
    permissions: invitePermissions,
    tokenFile: "",
    botUserId: "",
    botUsername: "",
    guildIds: [],
  };
  writeTemplates(home, [...existing, template]);
  return template;
}

export function rulesFromTemplate(template: BotTemplate, guildId = ""): OperationRules {
  return {
    org: template.org,
    seat: template.seat,
    engine: "desktop-cli",
    guildId,
    allow: template.allow,
    channelIds: template.channelIds,
    orgMemberIds: template.orgMemberIds,
    humanYesOutsideOrg: template.humanYesOutsideOrg,
    gates: template.gates,
  };
}

export async function addTemplateToServer(input: {
  home: string;
  id: string;
  guildId: string;
  tokenFile?: string;
  api?: DiscordApi;
}): Promise<{ template: BotTemplate; invite: string; view: TemplateView }> {
  const guildId = assertSnowflake(input.guildId, "Guild id");
  const current = findTemplate(input.home, input.id);
  const layout = homeLayout(input.home);
  const chosen = input.tokenFile || current.tokenFile || (input.api ? "" : layout.tokenFile);
  const tokenFile = chosen ? path.resolve(chosen) : "";
  const api = input.api ?? createDiscordApi(readToken(tokenFile));
  const bot = await api.me();
  const guildIds = current.guildIds.includes(guildId) ? current.guildIds : [...current.guildIds, guildId];
  const template: BotTemplate = {
    ...current,
    tokenFile,
    botUserId: bot.id,
    botUsername: bot.username,
    guildIds,
  };
  writeTemplates(
    input.home,
    listTemplates(input.home).map((row) => (row.id === template.id ? template : row)),
  );
  const rules = rulesFromTemplate(template, guildId);
  writeRules(layout.rulesFile, rules);
  const previous = readSubscription(layout.subscriptionFile);
  const subscription: Subscription = {
    engine: "desktop-cli",
    org: template.org,
    seat: template.seat,
    guildId,
    botUserId: bot.id,
    botUsername: bot.username,
    tokenFile,
    activeTemplateId: template.id,
    steps: {
      token: true,
      invited: previous?.steps.invited ?? false,
      rules: true,
      cli: previous?.steps.cli ?? false,
    },
  };
  writeSubscription(layout.subscriptionFile, subscription);
  return {
    template,
    invite: inviteUrl(bot.id, { permissions: template.permissions, guildId }),
    view: templateView(template),
  };
}

export function loadSpeakTarget(
  home: string,
  templateId: string | undefined,
  injected: DiscordApi | undefined,
  injectedSecret: string | null,
): { api: DiscordApi; secret: string | null; rules: OperationRules | null; botUserId: string } {
  const layout = homeLayout(home);
  if (!templateId) {
    const subscription = readSubscription(layout.subscriptionFile);
    if (injected) {
      return { api: injected, secret: injectedSecret, rules: readRules(layout.rulesFile), botUserId: subscription?.botUserId || "0" };
    }
    const token = readToken(subscription?.tokenFile || layout.tokenFile);
    return {
      api: createDiscordApi(token),
      secret: token,
      rules: readRules(layout.rulesFile),
      botUserId: subscription?.botUserId || "0",
    };
  }
  const template = findTemplate(home, templateId);
  const rules = rulesFromTemplate(template, template.guildIds[0] ?? "");
  if (injected) {
    return { api: injected, secret: injectedSecret, rules, botUserId: template.botUserId || "0" };
  }
  if (!template.tokenFile) {
    throw new RuleError(
      `Bind a token file before ${template.id} can speak. Run: densitymcp template add --id ${template.id} --token-file ~/.densitymcp/token --guild <server id>`,
    );
  }
  const token = readToken(template.tokenFile);
  return { api: createDiscordApi(token), secret: token, rules, botUserId: template.botUserId || "0" };
}

function writeTemplates(home: string, templates: BotTemplate[]): void {
  writeStoreJson(homeLayout(home).templatesFile, templates);
}
