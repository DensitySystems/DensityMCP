# DensityMCP

Onboard an AI subscription to Discord. The desktop CLI is the engine. Bot templates live here and can be added to a server. The bot can send direct messages, answer in a server, and answer in a thread, inside the org and seat rules you set.

The bot token stays in a file on this computer. This connector does not use the Density Systems bots.

## Four steps

1. Create an application at <https://discord.com/developers/applications>. Open **Bot**, reset the token, and turn **Message Content Intent** on.
2. Save that token in a file only your account can read, then name the org and the seat:

```bash
mkdir -p ~/.densitymcp
install -m 600 /dev/null ~/.densitymcp/token
# paste the token into that file, then:
densitymcp onboard --token-file ~/.densitymcp/token --org "Your Org" --seat desk
```

3. Open the invite URL the command prints. Add the bot to your server. Then:

```bash
densitymcp onboard --mark invited
```

4. Add the connector to the desktop CLI and mark that step:

```bash
densitymcp print-config
densitymcp onboard --mark cli
```

Grok can install the plugin instead of writing the config by hand. Install a tag, not the default branch. See [RELEASE.md](../../RELEASE.md).

Check progress with `densitymcp status`.

## Bot templates

Discord does not let a program create an application or a bot token. You create the application once in the Developer Portal. DensityMCP stores the template and builds the invite that adds that bot to a server.

```bash
densitymcp template create --name "Front desk" --org "Your Org" --seat desk --summary "Greets the room"
densitymcp template add --id front-desk --token-file ~/.densitymcp/token --guild 100000000000000009
```

Open the URL it prints. That URL is locked to the server id you passed. The template's org, seat, and rules become the active seat. Pass `template_id` on a speak tool when more than one template is bound.

## Rules

The seat rules live in `~/.densitymcp/rules.json`. Direct messages, server channels, and threads are on by default. A direct message to someone who is not listed as an org member waits for a human yes. That check also applies when `discord_say` posts into an open DM channel: the recipient comes from the channel, not from an optional user id.

`human_yes: true` is the model's statement that a person agreed. DensityMCP does not confirm that out of band. A later version should require a code the person pastes, or an approval on a witness channel.

```bash
densitymcp rules show
densitymcp rules set --dm on --servers on --threads on --human-yes on
densitymcp rules set --member 100000000000000004 --channel 100000000000000002
densitymcp rules set --gate "No private keys."
```

The same changes are the MCP tools `rules_show` and `rules_set`. State lives in `~/.densitymcp` (`DENSITYMCP_HOME` overrides it). An older `~/.discord-ai` directory is still read when the new one is absent.

## What the desktop CLI can do

| Tool | What it does |
| --- | --- |
| `subscription_status` | The four steps, the org, and the seat |
| `subscription_mark` | Mark the invite or the CLI step done |
| `template_list` / `template_create` / `template_add` | Bot templates, and the invite that adds one to a server |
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
