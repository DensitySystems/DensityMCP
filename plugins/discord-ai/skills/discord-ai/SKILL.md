---
name: discord-ai
description: Onboard an AI subscription to Discord and speak there under org and seat rules. Use when the person says connect Discord, onboard the AI subscription, direct message, or answer in a server or thread.
---

The desktop CLI is the engine for this AI subscription. Follow the four steps in order. Never ask the person to paste a bot token into the chat.

## Onboarding

1. They create a Discord application, save the bot token in `~/.discord-ai/token` (mode 600), and turn on Message Content Intent. Run `discord-ai onboard --token-file ~/.discord-ai/token --org "<org>" --seat "<seat>"`.
2. They open the invite URL that command prints and add the bot to the server. Then `discord-ai onboard --mark invited`, or call `subscription_mark` with step `invited`.
3. Read `rules_show`. Change org, seat, direct messages, servers, threads, members, channels, or gates with `rules_set`.
4. If these tools are not connected, run `discord-ai print-config` and add the MCP server. Then `discord-ai onboard --mark cli`.

`subscription_status` shows which step is next.

## Speaking

Read the gates before the first send.

- Direct message: `discord_pm`. If the person is outside the org, ask the human, then call again with `human_yes` true.
- Server channel: `discord_say` or `discord_reply`.
- Thread: `discord_reply` with `thread` true on a server message, `discord_say` when you already have the thread id, or `discord_thread` to open one.
- New messages: `discord_inbox`. The first call only marks the current tip. Answer each later item in the same place.

`SILENCE` sends nothing. Do not send tokens, keys, or payment promises. Stay inside the channel list when one is set.
