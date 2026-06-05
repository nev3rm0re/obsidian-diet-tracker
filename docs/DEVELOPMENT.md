# Development

## Prerequisites

- Node.js, Yarn
- Obsidian desktop (for manual testing)

## Commands

```bash
yarn install
yarn dev          # watch build
yarn test         # vitest
yarn test:watch
yarn build:core    # packages/diet-core tsc
yarn build        # test + build:core + tsc + plugin bundle
yarn build:mcp    # mcp-server esbuild bundle (inlines @diet-tracker/core)
yarn build:all    # build + build:mcp
yarn release      # build:all + release/diet-tracker.zip
yarn deploy       # build:all + copy to local vault
```

`deploy` copies the full staged bundle to:

`/Users/4ev3rm0re/Obsidian/.obsidian/plugins/diet-tracker/`

(including `mcp-server/dist/` and production `node_modules`). Override with `VAULT_PATH=… yarn deploy`.

After deploy: reload Obsidian or disable/enable the plugin.

## Project layout

```
main.ts                 plugin entry
packages/diet-core/     @diet-tracker/core — shared domain logic (CSV, macros, logging)
src/views/              ItemView shells
src/widgets/            feature UI
src/ui/                 shared buttons + view shell
src/utils/              Obsidian adapters only (vault I/O, MCP setup, weight load, charts)
styles.css              all plugin CSS
mcp-server/             thin MCP wrapper (esbuild bundle → dist/index.js)
docs/                   design system, components, data model, DECISIONS.md
.cursor/rules/          agent rules (design system, research vibecode)
.cursor/skills/         project skills (vibecoder workflow)
```

### Monorepo / build order

Yarn workspaces: `packages/*`, `mcp-server`. **Build core before plugin and MCP.**

1. `yarn test` — `packages/diet-core/**/*.test.ts` + `src/**/*.test.ts`
2. `yarn build:core` — emit `packages/diet-core/dist/`
3. Plugin esbuild bundles `@diet-tracker/core` from `packages/diet-core/src` into `main.js`
4. `yarn build:mcp` — esbuild bundles core into `mcp-server/dist/index.js` (external: MCP SDK, zod)

**Rule:** Do not duplicate domain logic in `mcp-server/src/` — change `@diet-tracker/core` once; both consumers pick it up. See [DECISIONS.md](./DECISIONS.md).

## Testing

Vitest; tests co-located as `*.test.ts` under `packages/diet-core/` and `src/` (plugin adapters). Build fails if tests fail.

Focus areas with coverage: serving units, log-entry merge/window, inventory lots, ingredient normalize, alcohol, macro calorie check.

## Pre-1.0 / research phase

This repo is **research**: entirely prompt/vibe-coded at 0.1.x. Agents should **reconsider prior decisions** and prefer lean code over compatibility shims.

- Delete unused code — no `@deprecated` until **1.0.0**
- Remove migration paths when vault data no longer needs them
- Rename in place; update plugin + MCP + docs together
- Record durable architecture/requirements in [DECISIONS.md](./DECISIONS.md)

Rules: `.cursor/rules/research-vibecode.mdc`  
Workflow skill: `.cursor/skills/vibecoder/SKILL.md`

## UI work

Before changing UI, read:

1. [DESIGN-SYSTEM.md](./DESIGN-SYSTEM.md)
2. [COMPONENTS.md](./COMPONENTS.md) — find existing widget/modal to extend

Agent rule `.cursor/rules/design-system.mdc` mirrors the quick checklist.

## MCP server

**End users:** Settings → AI / MCP Setup, or [MCP-SETUP.md](./MCP-SETUP.md).

**Maintainers:**

```bash
yarn build:mcp    # or yarn build:all
yarn release      # marketplace zip with bundled node_modules
```

Source lives in `mcp-server/`; release staging copies `dist/` + prod deps into the plugin folder.

Tool reference: [mcp-server/README.md](../mcp-server/README.md).

MCP runs standalone (Node process); vault CSV/JSON must exist on disk. Obsidian need not be running.

## Versioning

`manifest.json` and `package.json` are both **0.1.0**. Personal changelog: [CHANGELOG.md](../CHANGELOG.md).

No formal 1.0 until stable API and published release; expect breaking changes before then.

## Common pitfalls

| Issue | Cause / fix |
|-------|-------------|
| Plugin won't load | Check Obsidian console; often bad `loadSettings()` or duplicate plugin folder with same manifest id |
| Deploy no effect | Ensure copying to `diet-tracker/` not a stale `obsidian-diet-tracker/` folder |
| Templates/Targets layout wrong | View must use `mountDietTrackerViewShell()` like other pages |
| Ingredient not in picker | Reload ingredients in Today or restart view after CSV edit |
