# Diet Tracker — Obsidian Plugin

Personal Obsidian plugin for daily meal planning, macro tracking, inventory, and weight. Data lives in your vault as CSV/JSON — no external database.

**Architecture:** shared domain logic in `@diet-tracker/core` (`packages/diet-core`); plugin UI + MCP are thin consumers. See [docs/DECISIONS.md](./docs/DECISIONS.md).

**Version:** 0.1.0 (research — prompt/vibe-coded, pre-1.0; breaking changes and refactors expected)

## Features

| View | What it does |
|------|----------------|
| **Dashboard** | Month calendar (training/rest days, weekly review links) and **period report** — pick a date range for total eaten kcal, ingredients used, and weight change correlation |
| **Today** | Plan and log meals by **meal time**, macro totals vs targets, alcohol in totals, daily spine, use-first inventory, weight mini-chart, export to Markdown |
| **Templates** | Browse and edit reusable meal templates (two-column layout) |
| **Ingredients** | Ingredients database — display names, nutrition per g/ml, ABV for liquids, custom servings |
| **Inventory** | Inventory lots (expiry, FEFO); optional CSV import |
| **Targets** | Date-ranged macro target phases (rest vs training day) |
| **Weight** | Full weight tracker — chart, table, log/edit entries |

Shared top navigation across all views. Includes an **MCP server** bundled with the plugin for **Claude Desktop** and **Claude Code** — setup via **Settings → Diet Tracker → AI / MCP Setup**.

## Quick start

```bash
yarn install
yarn build          # runs tests + typecheck + bundle
```

Install into Obsidian: see [INSTALL.md](./INSTALL.md). For this machine:

```bash
yarn deploy   # plugin + MCP bundle → .obsidian/plugins/diet-tracker/
```

Enable **Diet Tracker** in Obsidian → Settings → Community plugins. Open via ribbon (utensils → **Today** / current diet day) or command palette (**Open Diet day**).

## Documentation

| Doc | Contents |
|-----|----------|
| [INSTALL.md](./INSTALL.md) | Build, copy, symlink, deploy |
| [docs/COMPONENTS.md](./docs/COMPONENTS.md) | Views, widgets, modals, UI helpers, utils map |
| [docs/DESIGN-SYSTEM.md](./docs/DESIGN-SYSTEM.md) | UI patterns, buttons, tables, Today view layout |
| [docs/DATA-MODEL.md](./docs/DATA-MODEL.md) | Vault file paths, schemas, terminology |
| [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md) | Scripts, tests, monorepo, MCP |
| [docs/DECISIONS.md](./docs/DECISIONS.md) | Architecture & requirement decision log |
| [CHANGELOG.md](./CHANGELOG.md) | Personal changelog |
| [docs/MCP-SETUP.md](./docs/MCP-SETUP.md) | Connect Claude Desktop or Claude Code |
| [mcp-server/README.md](./mcp-server/README.md) | MCP tools reference (developers) |

## Default vault paths

Configurable in **Settings → Diet Tracker**:

| Setting | Default |
|---------|---------|
| Weights | `Persona/Diet/weights.csv` |
| Ingredients | `Persona/Diet/ingredients.csv` |
| Ingredient servings | `Persona/Diet/ingredient-servings.csv` |
| Inventory lots | `Persona/Diet/inventory-lots.csv` |
| Day plans | `Persona/Diet/days/YYYY-MM-DD.json` |
| Meal templates | `Persona/Diet/meal-templates.json` |
| Target phases | `Persona/Diet/targets.csv` |

## Scripts

| Command | Description |
|---------|-------------|
| `yarn dev` | Watch build |
| `yarn test` | Vitest (72 tests) |
| `yarn build` | Test + `tsc` + production bundle |
| `yarn build:mcp` | Build MCP server (`mcp-server/dist/`) |
| `yarn build:all` | Plugin + MCP build |
| `yarn release` | Build all + `release/diet-tracker.zip` (marketplace artifact) |
| `yarn deploy` | Build all + install to local vault (plugin + MCP + node_modules) |

## Architecture (short)

```
main.ts
├── 6 ItemViews → mountDietTrackerViewShell() → widgets
├── settings.ts (paths, default meal times, daily spine)
└── src/utils/* (CSV/JSON I/O, macros, inventory, logging)

mcp-server/   bundled into plugin on release/deploy; also editable source in repo
styles.css    plugin styles (~4k lines)
```

## Terminology

- **Meal time** — user-facing name for a named block in the day (Breakfast, Morning shake, …). Internal types still use `MealSlot` / `slots[]` in JSON.
- **Entry** — one logged or planned item inside a meal time (single ingredient or grouped meal).
- **Planned vs logged** — planned counts toward *Planned* totals; logged counts toward *Eaten* and *Remaining*.

See [docs/DATA-MODEL.md](./docs/DATA-MODEL.md) for details.
