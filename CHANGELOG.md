# Changelog

Personal project changelog. Not a corporate release train — just a paper trail
so future-me can revert when future-me inevitably breaks something.

## [Unreleased]

Recent session — UI polish, terminology, cleanup. Keeping all of it.

### Today view

- **Meal time** terminology everywhere user-facing (was “slot”)
- Planned & logged sections: flat macro tables, no nested rounded boxes; logged meal times without green card borders
- Macro columns minimum width; meal time subtotal only when >1 entry; meal subtotal only when >1 ingredient
- Removed move button from planned entries

### Ingredients

- Combined **Macros are per [amount][g|ml]** on add/edit forms
- Log units via **Manage log units…** modal; fixed add-unit flow
- Removed Use First exclude checkbox from form (CSV field preserved)
- ABV + g/ml nutrition base save fixes; legacy CSV normalization

### Codebase

- Pre-1.0 / **research vibecode** rules: lean code, reconsider prior agent decisions, no `@deprecated` shims
- `loadSettings()` null-safe migration for `defaultMealTimes`
- Deploy targets single plugin folder: `.obsidian/plugins/diet-tracker/`
- **72 tests** passing

### Documentation

- Rewrote [README.md](./README.md)
- Added [docs/COMPONENTS.md](./docs/COMPONENTS.md), [DATA-MODEL.md](./docs/DATA-MODEL.md), [DEVELOPMENT.md](./docs/DEVELOPMENT.md)
- Expanded [docs/DESIGN-SYSTEM.md](./docs/DESIGN-SYSTEM.md)
- Project rules: `.cursor/rules/research-vibecode.mdc`, skill `.cursor/skills/vibecoder/SKILL.md`

### MCP bundle + Claude setup

- `yarn release` → `release/diet-tracker.zip` (plugin + MCP + prod node_modules)
- `yarn deploy` → full bundle to vault plugin folder
- Settings → **AI / MCP Setup** — copy Claude Desktop config, Claude Code command, install `.mcp.json`
- [docs/MCP-SETUP.md](./docs/MCP-SETUP.md)

---

## [0.1.0] - 2026-05-23

**Verdict: I like these changes. Keeping them.**

This is the first checkpoint where the plugin stopped feeling like a PoC and
started feeling like *my* daily diet tracker. Not polished, not “shipped” —
but real enough that I’d be annoyed if I lost it.

### What’s in here (and why I’m keeping it)

- **Shared nav + view shell** — finally consistent layout across views. No more
  padding hacks I’m secretly ashamed of (mostly).
- **Today view** — meal planner with day types, macro totals, alcohol in totals,
  collapsible logged slots, weight mini-chart. This is the reason the plugin exists.
- **Templates browser** — two-column browse/edit. Good enough to stop copy-pasting meals.
- **Ingredients + inventory lots** — display names, modals, fridge icon to add stock.
  The data model finally matches how I actually think about food.
- **Targets + weight** — phases and tracking wired into the same spine.
- **Tests (58)** — enough coverage that refactors don’t feel like roulette.
- **MCP server** — expanded tools for coach/automation experiments.

### Notes to future-me

- Layout on ultrawide/fullscreen still wants nav + content aligned — fix before
  calling this “done done”.
- `package.json` and `manifest.json` are both on 0.1.0 now. Formal tag can wait
  until the next commit feels worthy.
- Git is the safety net. Break things boldly; `git checkout` is your friend.

[0.1.0]: #010---2026-05-23
