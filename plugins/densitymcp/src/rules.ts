import { z } from "zod";

export type OperationRules = {
  org: string;
  seat: string;
  engine: "desktop-cli";
  guildId: string;
  allow: {
    dm: boolean;
    servers: boolean;
    threads: boolean;
  };
  channelIds: string[];
  orgMemberIds: string[];
  humanYesOutsideOrg: boolean;
  gates: string[];
};

export const defaultGates = [
  "Do not send credentials, tokens, or private keys.",
  "Do not move money or promise payment.",
  "A human yes is required before a direct message to someone outside the org. human_yes on the tool call is the model's statement, not a separate confirmation.",
  "Answer in the channel or thread where the person wrote.",
  "Keep each message under 2000 characters.",
];

export function defaultRules(org: string, seat: string, guildId = ""): OperationRules {
  return {
    org,
    seat,
    engine: "desktop-cli",
    guildId,
    allow: { dm: true, servers: true, threads: true },
    channelIds: [],
    orgMemberIds: [],
    humanYesOutsideOrg: true,
    gates: [...defaultGates],
  };
}

export class RuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuleError";
  }
}

export type RulesPatch = {
  org?: string;
  seat?: string;
  guildId?: string;
  dm?: boolean;
  servers?: boolean;
  threads?: boolean;
  channelIds?: string[];
  orgMemberIds?: string[];
  humanYesOutsideOrg?: boolean;
  gates?: string[];
};

function cleanName(value: string, label: string): string {
  const name = value.trim();
  if (!name || name.length > 80) {
    throw new RuleError(`${label} needs a name of 1 to 80 characters.`);
  }
  return name;
}

function cleanIdList(values: string[], label: string): string[] {
  if (values.length > 100) {
    throw new RuleError(`${label} can list at most 100 ids.`);
  }
  return values.map((value) => {
    if (!/^\d{17,20}$/.test(value)) {
      throw new RuleError(`${label} ids must be Discord snowflakes.`);
    }
    return value;
  });
}

const snowflake = /^\d{17,20}$/;

export const rulesSchema = z
  .object({
    org: z.string().trim().min(1).max(80),
    seat: z.string().trim().min(1).max(80),
    engine: z.literal("desktop-cli"),
    guildId: z.string().regex(/^(?:\d{17,20})?$/),
    allow: z
      .object({
        dm: z.boolean(),
        servers: z.boolean(),
        threads: z.boolean(),
      })
      .strict(),
    channelIds: z.array(z.string().regex(snowflake)).max(100),
    orgMemberIds: z.array(z.string().regex(snowflake)).max(100),
    humanYesOutsideOrg: z.boolean(),
    gates: z.array(z.string().trim().min(1).max(200)).max(20),
  })
  .strict();

export function parseStoredRules(value: unknown): OperationRules {
  const parsed = rulesSchema.safeParse(value);
  if (!parsed.success) {
    const where = parsed.error.issues[0]?.path.join(".") || "rules";
    throw new RuleError(`rules.json has an invalid ${where}. Fix the file or set the rules again.`);
  }
  return parsed.data;
}

export function applyRulesPatch(current: OperationRules | null, patch: RulesPatch): OperationRules {
  if (!current && (!patch.org?.trim() || !patch.seat?.trim())) {
    throw new RuleError("Name the org and the seat.");
  }
  const base = current ?? defaultRules(patch.org ?? "", patch.seat ?? "", patch.guildId ?? "");
  const next: OperationRules = {
    org: patch.org === undefined ? base.org : cleanName(patch.org, "Org"),
    seat: patch.seat === undefined ? base.seat : cleanName(patch.seat, "Seat"),
    engine: "desktop-cli",
    guildId: patch.guildId === undefined ? base.guildId : patch.guildId.trim(),
    allow: {
      dm: patch.dm ?? base.allow.dm,
      servers: patch.servers ?? base.allow.servers,
      threads: patch.threads ?? base.allow.threads,
    },
    channelIds: patch.channelIds === undefined ? base.channelIds : cleanIdList(patch.channelIds, "Channel"),
    orgMemberIds: patch.orgMemberIds === undefined ? base.orgMemberIds : cleanIdList(patch.orgMemberIds, "Org member"),
    humanYesOutsideOrg: patch.humanYesOutsideOrg ?? base.humanYesOutsideOrg,
    gates: patch.gates === undefined ? base.gates : cleanGates(patch.gates),
  };
  if (next.guildId && !/^\d{17,20}$/.test(next.guildId)) {
    throw new RuleError("Guild id must be a Discord snowflake.");
  }
  if (!next.org || !next.seat) {
    throw new RuleError("Name the org and the seat.");
  }
  return next;
}

function cleanGates(gates: string[]): string[] {
  if (gates.length > 20) {
    throw new RuleError("A seat can have at most 20 rules.");
  }
  return gates.map((gate) => {
    const text = gate.trim();
    if (!text || text.length > 200) {
      throw new RuleError("Each rule must be 1 to 200 characters.");
    }
    return text;
  });
}

export type Prepared = { post: false; reason: "silence" } | { post: true; text: string };

export function prepareContent(content: string, secret: string | null): Prepared {
  const text = content.trim();
  if (!text || text.toUpperCase() === "SILENCE") {
    return { post: false, reason: "silence" };
  }
  if (text.length > 2000) {
    throw new RuleError("Discord messages must be 2000 characters or fewer.");
  }
  if (secret && text.includes(secret)) {
    throw new RuleError("That message contains the bot token. It was not sent.");
  }
  return { post: true, text };
}
