# Release

The product name is DensityMCP. v0.2.0 renames the public repository to DensitySystems/DensityMCP. The v0.1.0 tag stays on the discord-ai release.

This connector is a desktop CLI plugin. The bot token stays on the person's computer. The Claude and ChatGPT connector directories currently take a public HTTPS server. Shipping this token to a hosted URL would put every installer's Discord bot on that server, so this release does not submit there.

Discord has no public API that creates an application or a bot token. A DensityMCP bot template stores the name, org, seat, and rules, then `template add` returns an invite URL for one server. The application itself is still created in the Developer Portal.

Discord's App Directory lists a Discord application. Each installer creates their own application in step 1. There is no shared Density Systems bot in this package.

## Marketplace this release uses

Grok installs plugins from a marketplace repository.

```bash
grok plugin validate plugins/densitymcp
grok plugin marketplace add /absolute/path/to/the/checkout
grok plugin install densitymcp --trust
```

From GitHub, install the tag. Do not install the default branch.

```bash
grok plugin marketplace add DensitySystems/DensityMCP --git-ref v0.2.1
grok plugin install DensitySystems/DensityMCP@v0.2.1#plugins/densitymcp --trust
```

`--git-ref v0.2.1` stores the marketplace source as `refs/tags/v0.2.1`, so a later marketplace update does not follow `main`. The install line fetches that tag and checks the plugin out of `plugins/densitymcp`. A full commit SHA works in the same position (`DensitySystems/DensityMCP@<40-character-sha>#plugins/densitymcp`) and is verified after fetch.

`--trust` loads the plugin's skills, command, and local MCP server without a second prompt. It does not grant a sandbox exception inside Discord. The server is `node dist/cli.js` on the installer's computer, and the bot token stays in that computer's token file. Trust means this repository's code runs with the installer's user privileges. Pin a tag or a commit before you grant it. Trusting the moving default branch trusts whatever that branch points at the next time the marketplace updates.

Each GitHub release from v0.2.1 on carries `densitymcp-<version>.tar.gz` and a `.sha256` file for that archive. The archive is the plugin directory without `node_modules`. Check it with `sha256sum -c densitymcp-<version>.tar.gz.sha256`.

Then the four steps in the README. The skill `densitymcp` is part of the plugin. Bot templates are `densitymcp template create` and `densitymcp template add`.

GitHub Actions workflow `.github/workflows/check.yml` runs `npm ci`, `npm test`, `npm run build`, and `grok plugin validate plugins/densitymcp` on every push to `main`, every pull request, and every `v*` tag. The Grok CLI in that workflow is `@xai-official/grok@1.0.100`.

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

## v0.2.1

- [x] `discord_say` into an open DM uses the channel recipients for the outside-org check
- [x] `human_yes` is documented as the model's statement, in PRIVACY.md and the README
- [x] Install docs pin `v0.2.1` and say what `--trust` grants
- [x] `npm test` and `npm run build`
- [x] `grok plugin validate plugins/densitymcp`
- [x] `rules.json` is parsed with zod
- [x] Inbox pages back toward the cursor and warns when the window is still short
- [x] User-Agent version comes from `package.json`
- [x] `SILENCE` does not open a thread
- [x] Tag `v0.2.1` on commit `b0486b4`. Release assets: `densitymcp-0.2.1.tar.gz` and `densitymcp-0.2.1.tar.gz.sha256` (`959e71dcef57428482e93f5252679dc03a18df5032695d6099322182f337ba0f`). Tags `v0.1.0` and `v0.2.0` are unchanged.
- [x] Workflow `check` passed on `main` and on tag `v0.2.1`

## Later, if a hosted directory is required

A hosted MCP server would need its own Discord application, OAuth so each installer approves their own server, and a privacy policy URL on a public site. That is a different product from the desktop CLI engine.
