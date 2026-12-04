# DensityMCP

A Grok marketplace with one plugin: onboard an AI subscription to Discord from a desktop CLI, and keep bot templates you can add to a server.

```bash
grok plugin marketplace add DensitySystems/DensityMCP --git-ref v0.2.1
grok plugin install DensitySystems/DensityMCP@v0.2.1#plugins/densitymcp --trust
```

`--trust` loads this plugin's local MCP server without a second prompt. The process runs on your computer. Pin the tag above. The default branch would trust whatever that branch points at the next time the marketplace updates.

The steps, the templates, and the tools are in [plugins/densitymcp/README.md](plugins/densitymcp/README.md).
