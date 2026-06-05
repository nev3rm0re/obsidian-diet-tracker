# Install the Diet Tracker MCP skill (Claude Code)

The agent skill ships with the plugin at:

`.obsidian/plugins/diet-tracker/mcp-server/diet-tracker-mcp/SKILL.md`

## Option A — project skill (recommended)

Symlink or copy into your vault's Claude skills folder:

```bash
mkdir -p ~/.claude/skills
ln -sf "$VAULT/.obsidian/plugins/diet-tracker/mcp-server/diet-tracker-mcp" ~/.claude/skills/diet-tracker-mcp
```

Replace `$VAULT` with your Obsidian vault path (e.g. `~/Obsidian`).

## Option B — vault project instructions

Add to vault root **`CLAUDE.md`**:

```markdown
# Diet Tracker

The **diet-tracker** MCP server is connected. Follow the skill at
`.obsidian/plugins/diet-tracker/mcp-server/diet-tracker-mcp/SKILL.md`:

1. Session start: `get_coach_context` or `get_day_plan`.
2. Eaten macros: only `totals.eatenNumbers` — never hand-sum parts.
3. Units: `part.unit` is a serving id; use `get_ingredient_servings` when needed.
4. Changes: MCP tools only — do not edit vault files directly.
```

## Claude Desktop

Paste the Option B block into project custom instructions, or tell Claude to read the full skill path at session start.

See also: `MCP-SETUP.md` in the plugin folder for MCP connection setup.
