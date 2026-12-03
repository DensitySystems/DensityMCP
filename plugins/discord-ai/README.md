# discord-ai

Onboard an AI subscription to Discord. The desktop CLI is the engine. The bot can send direct messages, answer in a server, and answer in a thread, inside the org and seat rules you set.

The bot token stays in a file on this computer. This connector does not use the Density Labs bots.

## Four steps

1. Create an application at <https://discord.com/developers/applications>. Open **Bot**, reset the token, and turn **Message Content Intent** on.
2. Save that token in a file only your account can read, then name the org and the seat:

```bash
mkdir -p ~/.discord-ai
install -m 600 /dev/null ~/.discord-ai/token
# paste the token into that file, then:
discord-ai onboard --token-file ~/.discord-ai/token --org "Your Org" --seat desk
```

3. Open the invite URL the command prints. Add the bot to your server. Then:

```bash
discord-ai onboard --mark invited
```

4. Add the connector to the desktop CLI and mark that step:

```bash
discord-ai print-config
discord-ai onboard --mark cli
```

Grok can install the plugin instead of writing the config by hand. See [RELEASE.md](../../RELEASE.md).

Check progress with `discord-ai status`.

## Rules

The seat rules live in `~/.discord-ai/rules.json`. Direct messages, server channels, and threads are on by default. A direct message to someone who is not listed as an org member waits for a human yes.

```bash
discord-ai rules show
discord-ai rules set --dm on --servers on --threads on --human-yes on
discord-ai rules set --member 100000000000000004 --channel 100000000000000002
discord-ai rules set --gate "No private keys."
```

The same changes are the MCP tools `rules_show` and `rules_set`.

## What the desktop CLI can do

| Tool | What it does |
| --- | --- |
| `subscription_status` | The four steps, the org, and the seat |
| `subscription_mark` | Mark the invite or the CLI step done |
| `rules_show` / `rules_set` | Read or replace the rules of operation |
| `discord_pm` | Direct message a person |
| `discord_say` | Post in a server channel, a thread, or an open DM |
| `discord_reply` | Reply in place, or open a thread on a server message |
| `discord_thread` | Start a thread and post the first line |
| `discord_history` | Read a channel the rules allow |
| `discord_inbox` | New messages since the last check |

The first inbox check marks the current tip and returns nothing. Ask for history when you need the backlog. `SILENCE` sends nothing.

## Develop

```bash
npm install
npm test
npm run build
```

Node 20.19 or newer.
