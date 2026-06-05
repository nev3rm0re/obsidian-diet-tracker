# MCP setup — Claude Desktop & Claude Code

Diet Tracker ships an MCP server inside the plugin folder. After enabling the plugin, connect Claude in a few steps.

**Requires:** Obsidian desktop, [Node.js 18+](https://nodejs.org/), and a Diet Tracker install that includes `mcp-server/dist/` (marketplace release or `yarn deploy`).

---

## Quick setup (in Obsidian)

1. **Settings → Diet Tracker → AI / MCP Setup**
2. Check prerequisites: Node.js ✓, MCP bundle ✓
3. Choose your client below

---

## Claude Desktop

1. Click **Copy config** in plugin settings
2. Open Claude → **Settings → Developer → Edit Config**
3. Merge the copied JSON under `"mcpServers"` (keep any existing servers)
4. Restart Claude Desktop

**Config file locations:**

| OS | Path |
|----|------|
| macOS | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Windows | `%APPDATA%\Claude\claude_desktop_config.json` |

The config points at:

`{vault}/.obsidian/plugins/diet-tracker/mcp-server/dist/index.js`

with `VAULT_PATH` set to your vault root.

---

## Claude Code CLI

### Option A — command (terminal)

1. Click **Copy command** in plugin settings
2. Paste and run in Terminal (vault can be any directory; command uses absolute paths)
3. Open your vault folder in Claude Code
4. Run `/mcp` to verify **diet-tracker** appears

### Option B — `.mcp.json` in vault

1. Click **Install .mcp.json in vault** in plugin settings
2. Open the **vault root** as your Claude Code project
3. Run `/mcp` to verify **diet-tracker** appears

If Claude Code ignores `.mcp.json`, add to `.claude/settings.local.json`:

```json
{
  "enableAllProjectMcpServers": true
}
```

See [Claude Code MCP docs](https://code.claude.com/docs/en/mcp).

### Claude project instructions

So Claude uses correct macro math and MCP tools only, install the agent skill:

| Option | Location |
|--------|----------|
| **Full skill** (shipped with plugin) | `.obsidian/plugins/diet-tracker/mcp-server/diet-tracker-mcp/SKILL.md` |
| **Install guide** | `.obsidian/plugins/diet-tracker/mcp-server/diet-tracker-mcp/SKILL.example.md` |

In Claude Code, symlink or copy the skill folder to `~/.claude/skills/diet-tracker-mcp`, or add a short pointer in vault **`CLAUDE.md`** (see SKILL.example.md).

In Claude Desktop, paste the SKILL.example.md block into project custom instructions or point Claude at the skill path at session start.

---

## Command palette

- **Diet Tracker: Copy MCP config for Claude Desktop**
- **Diet Tracker: Install Claude Code MCP config in vault**

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| MCP bundle missing | Reinstall plugin; ensure `mcp-server/dist/index.js` exists under the plugin folder |
| Tools fail / wrong paths | Confirm `VAULT_PATH` in config matches your vault; open Obsidian once so plugin settings exist |
| Node not found | Install Node.js; Claude/MCP runs `node` on your system PATH |
| Server won't start / SyntaxError | Reinstall plugin; `dist/index.js` must have a single `#!/usr/bin/env node` line (run `yarn test:mcp` from repo to verify) |
| Macro paths wrong | File paths come from **Settings → Diet Tracker**; MCP reads `.obsidian/plugins/diet-tracker/data.json` |

---

## Maintainer

Build and ship the bundle:

```bash
yarn release    # → release/diet-tracker.zip (plugin + mcp-server + node_modules)
yarn deploy     # → local vault .obsidian/plugins/diet-tracker/
VAULT_PATH=~/Obsidian yarn test:mcp   # smoke-test stdio MCP (initialize, tools/list, get_day_plan)
```

See [DEVELOPMENT.md](./DEVELOPMENT.md).
