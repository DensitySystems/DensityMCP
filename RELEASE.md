# Release

The product name is DensityMCP. v0.2.0 renames the public repository to DensitySystems/DensityMCP. The v0.1.0 tag stays on the discord-ai release.

This connector is a desktop CLI plugin. The bot token stays on the person's computer. The Claude and ChatGPT connector directories currently take a public HTTPS server. Shipping this token to a hosted URL would put every installer's Discord bot on that server, so this release does not submit there.

Discord has no public API that creates an application or a bot token. A DensityMCP bot template stores the name, org, seat, and rules, then `template add` returns an invite URL for one server. The application itself is still created in the Developer Portal.

Discord's App Directory lists a Discord application. Each installer creates their own application in step 1. There is no shared Density Labs bot in this package.

## Marketplace this release uses

Grok installs plugins from a marketplace repository.

```bash
grok plugin validate plugins/densitymcp
grok plugin marketplace add /absolute/path/to/the/checkout
grok plugin install densitymcp --trust
```

From GitHub, after the repository is public:

```bash
grok plugin marketplace add DensitySystems/DensityMCP
grok plugin install densitymcp --trust
```

Then the four steps in the README. The skill `densitymcp` is part of the plugin. Bot templates are `densitymcp template create` and `densitymcp template add`.

## v0.1.0

These checks were recorded for the first release, tag `v0.1.0` at commit `5884f49`, repository https://github.com/DensitySystems/discord-ai. That tag is not moved.

- [x] `npm test` (16 tests) and `npm run build` (one file, `plugins/discord-ai/dist/cli.js`)
- [x] `grok plugin validate plugins/discord-ai`
- [x] Throwaway home installed plugin `discord-ai`
- [x] Privacy note was `plugins/discord-ai/PRIVACY.md`
- [x] No lab bot token was in the tree
- [x] Install from GitHub and run `discord-ai status`

## v0.2.0

- [x] `npm test` (19 tests) and `npm run build` (one file, `plugins/densitymcp/dist/cli.js`)
- [x] `grok plugin validate plugins/densitymcp`
- [x] Throwaway home: marketplace add found 1 plugin and `grok plugin install densitymcp --trust` installed it. `densitymcp status` printed step 1.
- [x] Tool titles and `readOnlyHint` / `destructiveHint` are set. Sends are additive (`destructiveHint: false`, `openWorldHint: true`). `rules_set` replaces the local rule file (`destructiveHint: true`). `template_create` is additive. `template_add` is idempotent and `openWorldHint: true`.
- [x] Privacy note is `plugins/densitymcp/PRIVACY.md`
- [x] No lab bot token is in the tree
- [x] Tag `v0.2.0` on https://github.com/DensitySystems/DensityMCP (commit `95cbbdb`). Tag `v0.1.0` remains `5884f49`.
- [x] Install from GitHub in a throwaway Grok home (`densitymcp@DensityMCP`) and run `densitymcp status`

Checked on this workstation with a fake Discord API. A live server still needs the installer's own application from the Developer Portal. DensityMCP does not mint that application.

## Later, if a hosted directory is required

A hosted MCP server would need its own Discord application, OAuth so each installer approves their own server, and a privacy policy URL on a public site. That is a different product from the desktop CLI engine.
