---
name: diet-tracker-mcp
description: >-
  Diet Tracker MCP server — thin stdio wrapper over @diet-tracker/core. Use when
  editing mcp-server, MCP tools/resources, macro totals from get_day_plan or
  get_coach_context, ingredient servings/units in agent workflows, or fixing
  MCP/plugin kcal drift. Prevents duplicating calculators or editing deleted
  mcp-server utils.
---

# Diet Tracker MCP server

The MCP server exposes vault CSV/JSON to Claude. It is **not** a second implementation of diet logic.

**Read first:** [`docs/DECISIONS.md`](../../../docs/DECISIONS.md), [`mcp-server/README.md`](../../../mcp-server/README.md), [`docs/DATA-MODEL.md`](../../../docs/DATA-MODEL.md) (servings section).

---

## Architecture (non-negotiable)

```
packages/diet-core/     @diet-tracker/core — ALL domain logic (bundled into MCP dist)
mcp-server/src/index.ts ONLY thin layer: env, readFile/writeFile, MCP handlers, JSON shape
```

| Layer | Edit when… | Do **not** add |
|-------|------------|----------------|
| `packages/diet-core/` | CSV parsers, macros, log-entry, servings resolver, coach context | Obsidian imports |
| `mcp-server/src/index.ts` | New tool, path loading, handler wiring | Calculators, parsers, duplicate types |
| `mcp-server/esbuild.config.mjs` | Bundle config only | Domain code |

**Deleted forever (do not recreate):** `mcp-server/src/utils/*` — calculator, parsers, log-entry, types, spine, weights, etc.

If you need new macro/CSV behavior → change **core once** → rebuild MCP (`yarn build:mcp`). Plugin and MCP both pick it up.

---

## Servings & units (why agents get kcal wrong)

Macros depend on **`ingredient-servings.csv`**, not just `ingredients.csv`.

### Data model

- **`ingredients.csv`** — nutrition per `nutrition_base` / `nutrition_per` (usually per 100 g or 100 ml).
- **`ingredient-servings.csv`** — custom **log unit ids** per ingredient: `slice`, `can`, `glass`, `scoop`, `100g`, `large_egg`, etc., each with gram/ml equivalent.
- **Day plan parts** — `{ ingredient, quantity, unit }` where **`unit` is a serving id**, not always `"g"` or `"ml"`.

Examples that break naive math:

- `integral_bread`, qty `2`, unit `slice`
- `heinz_baked_beans`, qty `1`, unit `can`
- `panceta_curada`, qty `40`, unit `100g` (quantity × serving → grams)

Global `g` and `ml` are implicit; custom rows live in servings CSV.

### Core API (always pass `servingRows`)

```typescript
import {
  parseIngredientServingsCSV,
  calculateDayTotals,
  calculatePartMacros,
  calculateEntryMacros,
  buildDayPlanDetail,
  buildCoachContext,
} from "@diet-tracker/core";

const servingRows = content ? parseIngredientServingsCSV(content) : [];
const { eaten } = calculateDayTotals(plan, ingredients, servingRows);
const macros = calculatePartMacros(part, ingredients, servingRows);
```

**Never** reimplement unit→gram conversion in MCP. Use core `resolvePartServing` / `calculatePartMultiplier` via the functions above.

### MCP must load servings on every macro path

In `mcp-server/src/index.ts`:

- `loadIngredientServings()` reads `INGREDIENT_SERVINGS_PATH` (default `Persona/Diet/ingredient-servings.csv`).
- Paths also come from plugin `data.json` via `resolveVaultPaths()` when `PLUGIN_DATA_PATH` or vault plugin data exists.
- **Every** call to `calculate*`, `buildDayPlanDetail`, `buildCoachContext` must receive `servingRows`.

Missing servings CSV → eaten kcal can be **thousands off** (see regression test below).

---

## Authoritative numbers for agents

For `get_day_plan` and `get_coach_context`:

| Field | Use |
|-------|-----|
| `totals.eatenNumbers` | **Authoritative** numeric eaten macros (matches Obsidian Today) |
| `totals.eaten` | Display strings only — do not sum or re-parse |
| `totals.projectedNumbers` | Planned remaining |

Do not hand-roll kcal from raw `parts[]` without core + servings.

---

## What to edit (checklist)

### MCP-only changes (stay in `index.ts`)

- New MCP tool / resource registration
- Env vars, `resolveVaultPaths()`, `readFile` / `writeFile`
- Passing loaded data into core functions
- JSON response formatting that is truly MCP-specific (prefer exporting from core if reused)

### Core changes (required for logic bugs)

- Wrong kcal / wrong unit conversion → `packages/diet-core/src/macro-calculator.ts`, `ingredient-serving-resolver.ts`, `ingredient-servings-csv.ts`
- Log merge / inventory deduct → `log-entry.ts`, `inventory-resolver.ts`
- Day plan detail / coach context → `day-plan-detail.ts`, `coach-context.ts`

### Tests

- General domain: `packages/diet-core/src/**/*.test.ts`
- **Servings regression:** `packages/diet-core/src/may26-macro-parity.test.ts` — May 26 fixture, eaten kcal ≈ 4550–4650; asserts with-servings >> without-servings
- MCP smoke: `yarn test:mcp` (initialize, tools/list, get_day_plan)

---

## Build & verify

```bash
yarn test                          # core + plugin tests
yarn build:mcp                     # esbuild bundles core into mcp-server/dist/index.js
VAULT_PATH=~/Obsidian yarn test:mcp
yarn deploy                        # plugin + MCP → vault .obsidian/plugins/diet-tracker/
```

MCP runtime deps: `@modelcontextprotocol/sdk`, `zod` only — `@diet-tracker/core` is **inlined** at build time (not an npm install in staged bundle).

**Shebang:** only esbuild banner adds `#!/usr/bin/env node` — do not put shebang in `mcp-server/src/index.ts` (duplicate breaks `node dist/index.js`).

---

## Anti-patterns (stop immediately)

| Anti-pattern | Why |
|--------------|-----|
| Create `mcp-server/src/utils/calculator.ts` | Duplicates core; will drift |
| Macro math using only `ingredients.csv` | Ignores custom units |
| Treat `part.unit` as always g/ml | Wrong for slice/can/glass |
| Edit user's vault files in the repo | Vault is external (`~/Obsidian/...`) |
| Copy-paste plugin `src/utils/*` into MCP | Use `@diet-tracker/core` |
| Summarize `totals.eaten` strings for coaching | Use `totals.eatenNumbers` |

---

## MCP file map

| File | Role |
|------|------|
| `mcp-server/src/index.ts` | Sole MCP source file |
| `mcp-server/esbuild.config.mjs` | Bundle + core alias |
| `mcp-server/dist/index.js` | Deployed entry (Claude runs this) |
| `scripts/smoke-test-mcp.mjs` | Stdio smoke test |
| `packages/diet-core/src/index.ts` | Public core exports |

---

## When changing tools

1. Grep `mcp-server/src/index.ts` for similar tools — copy **loading pattern** (ingredients + **servings** + phases).
2. Implement behavior in core if it touches macros, CSV, or log semantics.
3. Wire tool handler in `index.ts` only.
4. Run `yarn test`, `yarn test:mcp`, update `mcp-server/README.md` and `mcp-server/diet-tracker-mcp/SKILL.md` if tool contract changes.
5. Append durable decisions to `docs/DECISIONS.md`.

---

## Related

- Plugin UI macros: same core, same servings — [`docs/COMPONENTS.md`](../../../docs/COMPONENTS.md)
- **Claude using MCP (not developing it):** [`mcp-server/diet-tracker-mcp/SKILL.md`](../../../mcp-server/diet-tracker-mcp/SKILL.md) — tool-only agent skill; extend MCP if data is missing
- General research workflow: [`.cursor/skills/vibecoder/SKILL.md`](../vibecoder/SKILL.md)
