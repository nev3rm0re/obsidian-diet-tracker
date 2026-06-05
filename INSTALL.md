# Installation

## Prerequisites

- [Obsidian](https://obsidian.md/) installed
- Node.js and Yarn (for building from source)

## Build the Plugin

```bash
cd /path/to/obsidian-diet-tracker
yarn install
yarn build:all
```

Build runs tests first — fix any failures before installing.

## Install to Obsidian

Plugin id: **`diet-tracker`**. Install into your vault’s `.obsidian/plugins/diet-tracker/` folder.

The install includes the **MCP server** at `mcp-server/` (with `node_modules` when using `yarn deploy` or `yarn release`).

### Deploy script (recommended)

```bash
yarn deploy
```

Uses `VAULT_PATH` env var, defaulting to `/Users/4ev3rm0re/Obsidian`:

```bash
VAULT_PATH="/path/to/your/vault" yarn deploy
```

### Manual copy

After `yarn build:all` and staging (or unzip `release/diet-tracker.zip`):

```bash
VAULT_PATH="/path/to/your/vault"
cp -r release/staging/diet-tracker/* "$VAULT_PATH/.obsidian/plugins/diet-tracker/"
```

### Marketplace zip

```bash
yarn release
# → release/diet-tracker.zip
```

Unzip contents into `{vault}/.obsidian/plugins/diet-tracker/`.

## Enable the Plugin

1. Open Obsidian
2. Go to **Settings** → **Community plugins**
3. Disable **Restricted mode** if prompted
4. Find **Diet Tracker** in the list and enable it

## Verify Installation

- Top nav: Dashboard, Today, Templates, Ingredients, Inventory, Targets, Weight
- **Settings → Diet Tracker → AI / MCP Setup** — Node.js ✓, MCP bundle ✓
- Command palette: `Diet Tracker: Open Meal Planner` (Today)

## Connect Claude (MCP)

After install, open **Settings → Diet Tracker → AI / MCP Setup** or see [docs/MCP-SETUP.md](./docs/MCP-SETUP.md).

Requires **Node.js 18+** on your machine (MCP runs outside Obsidian).

## Development Workflow

Symlink the repo for plugin-only dev (MCP from repo `mcp-server/`):

```bash
VAULT_PATH="/Users/4ev3rm0re/Obsidian"
rm -rf "$VAULT_PATH/.obsidian/plugins/diet-tracker"
ln -s "$(pwd)" "$VAULT_PATH/.obsidian/plugins/diet-tracker"
```

Use **`yarn deploy`** instead of symlink when testing the bundled MCP layout.

Then run `yarn dev` for watch mode. Reload Obsidian after each rebuild.

## More documentation

- [README.md](./README.md) — features overview
- [docs/MCP-SETUP.md](./docs/MCP-SETUP.md) — Claude Desktop & Code
- [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md) — tests, conventions, troubleshooting
