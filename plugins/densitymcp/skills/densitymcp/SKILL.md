---
name: densitymcp
description: Onboard an AI subscription to Discord with DensityMCP, create a bot template, or add that template to a server. Use when the person says DensityMCP, connect Discord, bot template, direct message, or answer in a server or thread.
---

The desktop CLI is the engine for this AI subscription. Follow the four steps in order. Never ask the person to paste a bot token into the chat.

## Onboarding

1. They create a Discord application, save the bot token in `~/.densitymcp/token` (mode 600), and turn on Message Content Intent. Run `densitymcp onboard --token-file ~/.densitymcp/token --org "<org>" --seat "<seat>"`.
2. They open the invite URL that command prints and add the bot to the server. Then `densitymcp onboard --mark invited`, or call `subscription_mark` with step `invited`.
3. Read `rules_show`. Change org, seat, direct messages, servers, threads, members, channels, or gates with `rules_set`.
4. If these tools are not connected, run `densitymcp print-config` and add the MCP server. Then `densitymcp onboard --mark cli`.

`subscription_status` shows which step is next.

## Bot templates

A template is a bot definition inside DensityMCP: name, org, seat, and rules. Discord does not offer an API that mints a new application, so the Discord application and its token still come from the Developer Portal. DensityMCP binds that token to the template and builds the invite that adds it to one server.

1. `template_create` with a name, an org, and a seat. Or `densitymcp template create --name "Front desk" --org "<org>" --seat desk`.
2. `template_add` with the template id and the server id, after the token file exists. Or `densitymcp template add --id front-desk --token-file ~/.densitymcp/token --guild <server id>`.
3. Open the invite URL and authorize that server.
4. Speak with `template_id` set to that template. Omit it to use the active seat.

## Speaking

Read the gates before the first send.

- Direct message: `discord_pm`. If the person is outside the org, ask the human, then call again with `human_yes` true. An open DM channel passed to `discord_say` uses the same check on the channel's recipients. `human_yes` records your statement that a person agreed. It is not a separate confirmation from that person.
- Server channel: `discord_say` or `discord_reply`.
- Thread: `discord_reply` with `thread` true on a server message, `discord_say` when you already have the thread id, or `discord_thread` to open one.
- New messages: `discord_inbox`. The first call only marks the current tip. Answer each later item in the same place.

`SILENCE` sends nothing. Do not send tokens, keys, or payment promises. Stay inside the channel list when one is set.
