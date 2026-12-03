# Release

This connector is a desktop CLI plugin. The bot token stays on the person's computer. The Claude and ChatGPT connector directories currently take a public HTTPS server. Shipping this token to a hosted URL would put every installer's Discord bot on that server, so this release does not submit there.

Discord's App Directory lists a Discord application. Each installer creates their own application in step 1. There is no shared Density Labs bot in this package.

## Marketplace this release uses

Grok installs plugins from a marketplace repository.

```bash
grok plugin validate .
grok plugin marketplace add /absolute/path/to/discord-ai
grok plugin install discord-ai --trust
```

From GitHub, after the repository is public:

```bash
grok plugin marketplace add DensitySystems/discord-ai
grok plugin install discord-ai --trust
```

Then the four steps in the README. The skill `discord-ai` is part of the plugin.

## Checklist

- [x] `npm test` (16 tests) and `npm run build` (one file, `plugins/discord-ai/dist/cli.js`)
- [x] `grok plugin validate plugins/discord-ai`
- [x] Throwaway home: `grok plugin marketplace add` found 1 plugin and `grok plugin install discord-ai --trust` installed it
- [x] Tool titles and `readOnlyHint` / `destructiveHint` are set. Sends are additive (`destructiveHint: false`, `openWorldHint: true`). `rules_set` replaces the local rule file (`destructiveHint: true`).
- [x] Privacy note is `plugins/discord-ai/PRIVACY.md`
- [x] No lab bot token is in the tree
- [x] Tag `v0.1.0` on https://github.com/DensitySystems/discord-ai
- [x] Install from GitHub in a throwaway Grok home and run `discord-ai status`

Checked on this workstation with a fake Discord API. A live server still needs the installer's own application from step 1.

## Later, if a hosted directory is required

A hosted MCP server would need its own Discord application, OAuth so each installer approves their own server, and a privacy policy URL on a public site. That is a different product from the desktop CLI engine.
