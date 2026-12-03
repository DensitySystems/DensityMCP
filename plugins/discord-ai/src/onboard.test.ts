import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import type { DiscordApi } from "./discord.ts";
import { checklist, inviteUrl, nextStep, runOnboard } from "./onboard.ts";
import { readRules } from "./store.ts";

function api(): DiscordApi {
  return {
    async me() {
      return { id: "100000000000000001", username: "Harness" };
    },
    async getChannel() {
      throw new Error("unused");
    },
    async listGuildChannels() {
      return [];
    },
    async listOpenThreads() {
      return [];
    },
    async listDmChannels() {
      return [];
    },
    async recentMessages() {
      return [];
    },
    async send() {
      throw new Error("unused");
    },
    async openDm() {
      throw new Error("unused");
    },
    async threadFromMessage() {
      throw new Error("unused");
    },
    async startThread() {
      throw new Error("unused");
    },
  };
}

test("onboarding is four short steps and never writes the token into the subscription", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "discord-ai-"));
  const tokenFile = path.join(home, "token");
  writeFileSync(tokenFile, "super-secret-token-value\n", { mode: 0o644 });
  chmodSync(tokenFile, 0o644);
  await assert.rejects(
    () => runOnboard({ home, tokenFile, org: "Acme", seat: "desk", api: api() }),
    /chmod 600/,
  );

  chmodSync(tokenFile, 0o600);
  const report = await runOnboard({ home, tokenFile, org: "Acme", seat: "desk", api: api() });
  assert.equal(report.steps[0]?.done, true);
  assert.equal(report.steps[1]?.done, false);
  assert.equal(report.steps[2]?.done, true);
  assert.equal(report.steps[3]?.done, false);
  assert.equal(nextStep(report.steps)?.n, 2);
  assert.equal(report.invite, inviteUrl("100000000000000001"));
  assert.equal(JSON.stringify(report.subscription).includes("super-secret-token-value"), false);
  assert.equal(readRules(path.join(home, "rules.json"))?.seat, "desk");

  const invited = await runOnboard({ home, mark: "invited" });
  assert.equal(invited.steps[1]?.done, true);
  const finished = await runOnboard({ home, mark: "cli" });
  assert.equal(checklist(finished.subscription, finished.rules).every((step) => step.done), true);
});
