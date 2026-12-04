import assert from "node:assert/strict";
import test from "node:test";

import { createDiscordApi } from "./discord.ts";
import { productVersion } from "./version.ts";

const token = "BotTokenValueThatMustStayHidden99";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

test("direct messages and thread posts use the Discord routes, and errors hide the token", async () => {
  const calls: { url: string; body?: string; authorization: string; userAgent: string }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      body: typeof init?.body === "string" ? init.body : undefined,
      authorization: headers.get("authorization") ?? "",
      userAgent: headers.get("user-agent") ?? "",
    });
    if (url.endsWith("/users/@me/channels") && init?.method === "POST") {
      return jsonResponse(200, {
        id: "100000000000000008",
        type: 1,
        recipients: [{ id: "100000000000000005", username: "ada" }],
      });
    }
    if (url.includes("/messages/100000000000000006/threads")) {
      return jsonResponse(200, { id: "100000000000000003", type: 11, parent_id: "100000000000000002" });
    }
    if (url.endsWith("/messages") && init?.method === "POST") {
      return jsonResponse(401, { message: `bad ${token}`, token });
    }
    return jsonResponse(500, { token });
  };

  const api = createDiscordApi(token, fetchImpl);
  const dm = await api.openDm("100000000000000005");
  assert.equal(dm.id, "100000000000000008");
  assert.deepEqual(dm.recipientIds, ["100000000000000005"]);
  assert.equal(calls[0]?.authorization, `Bot ${token}`);
  assert.equal(calls[0]?.userAgent, `densitymcp/${productVersion()}`);
  assert.match(calls[0]?.body ?? "", /100000000000000005/);

  const thread = await api.threadFromMessage("100000000000000002", "100000000000000006", "Launch");
  assert.equal(thread.type, 11);

  await assert.rejects(() => api.send(dm.id, "hello"), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.equal(error.message.includes(token), false);
    assert.match(error.message, /rejected the bot token/);
    return true;
  });
});
