import { RuleError, type OperationRules } from "./rules.ts";

export type Channel = {
  id: string;
  type: number;
  name?: string;
  parent_id?: string | null;
  recipientIds?: string[];
};

export type Place = "dm" | "server" | "thread";

export function placeOf(type: number): Place | "other" {
  if (type === 1 || type === 3) return "dm";
  if (type === 10 || type === 11 || type === 12) return "thread";
  if (type === 0 || type === 5) return "server";
  return "other";
}

export function assertRulesReady(rules: OperationRules | null): OperationRules {
  if (!rules?.org || !rules.seat) {
    throw new RuleError("Set the org and the seat before sending. Use rules_set or densitymcp rules set.");
  }
  return rules;
}

export function assertPlace(rules: OperationRules, place: Place): void {
  if (place === "dm" && !rules.allow.dm) {
    throw new RuleError("Direct messages are off in the seat rules.");
  }
  if (place === "server" && !rules.allow.servers) {
    throw new RuleError("Server messages are off in the seat rules.");
  }
  if (place === "thread" && !rules.allow.threads) {
    throw new RuleError("Thread messages are off in the seat rules.");
  }
}

export function assertChannelAllowed(rules: OperationRules, channel: Channel): void {
  if (rules.channelIds.length === 0) return;
  if (placeOf(channel.type) === "dm") return;
  const parent = channel.parent_id ?? "";
  if (rules.channelIds.includes(channel.id) || (parent !== "" && rules.channelIds.includes(parent))) {
    return;
  }
  throw new RuleError("That channel is outside the seat's channel list.");
}

export function assertHumanYes(rules: OperationRules, userId: string, humanYes: boolean): void {
  if (!rules.humanYesOutsideOrg) return;
  if (rules.orgMemberIds.includes(userId)) return;
  if (humanYes) return;
  throw new RuleError(
    "This direct message is to someone outside the org. The rules require a human yes. Ask, then call again with human_yes true.",
  );
}

export function assertDmRecipients(rules: OperationRules, channel: Channel, humanYes: boolean): void {
  const recipients = channel.recipientIds ?? [];
  if (recipients.length === 0) {
    throw new RuleError(
      "This direct message channel has no recipient on record, so the outside-org check cannot run. It was not sent.",
    );
  }
  for (const recipientId of recipients) {
    assertHumanYes(rules, recipientId, humanYes);
  }
}

export function requirePlace(channel: Channel, expected: Place): void {
  const place = placeOf(channel.type);
  if (place === "other") {
    throw new RuleError("That Discord channel is not a direct message, a server channel, or a thread.");
  }
  if (place !== expected) {
    throw new RuleError(`That channel is a ${place}, so this action does not apply.`);
  }
}
