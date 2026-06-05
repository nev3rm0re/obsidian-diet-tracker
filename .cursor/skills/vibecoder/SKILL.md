---
name: vibecoder
description: >-
  Lean development for the Obsidian Diet Tracker research prototype — entirely
  prompt/vibe-coded, no human implementation baseline. Use when implementing
  features, refactoring, simplifying, deleting dead code, reconsidering prior
  agent decisions, or when the user mentions research phase, vibe-coding, or
  making the codebase leaner.
---

# Vibecoder — Diet Tracker (research phase)

This project is **research**: a personal Obsidian plugin at **0.1.x**, built iteratively via prompts. Every line of code is agent output. The user's contribution is prompts, vault data, and direction — not hand-written source.

**Implication:** You are not maintaining someone else's architecture. You are continuing an experiment. Optimize for **clarity and leanness today**, not reverence for yesterday's agent.

---

## Mindset

| Do | Don't |
|----|-------|
| Question over-engineering from earlier sessions | Treat old code as "the design" |
| Delete unused paths in the same PR as the feature | Add `@deprecated`, aliases, or parallel APIs pre-1.0 |
| Rename internal types when terminology settles (`MealSlot` → user says meal time) | Keep dual names "for compatibility" with no external users |
| One migration path for **this user's vault**, then remove when done | Maintain migrations for imaginary installs |
| Read docs, then fix docs that lie | Preserve wrong docs to match wrong code |

**Sacred:** user's vault CSV/JSON data, stated prompts, tests that encode real behavior bugs (e.g. log-entry merge). **Not sacred:** internal module boundaries, CSS class sprawl, duplicate plugin/MCP copies, comment debt.

---

## Before writing code

1. **Read the prompt** — scope to what was asked; no drive-by refactors unless they directly reduce debt in touched files.
2. **Skim** `docs/COMPONENTS.md` — know where things live; domain logic is in `@diet-tracker/core` (`packages/diet-core/`).
3. **Skim** `docs/DESIGN-SYSTEM.md` for UI tasks.
4. **Grep** for existing behavior — extend before inventing parallel systems.
5. **Ask implicitly:** "Would a lean single-path version delete half of this?"

---

## Simplification triggers

Reconsider and often **replace** when you see:

- Two names for the same concept (UI says meal time, export still says slot — pick one direction per change)
- Plugin + `mcp-server/` duplicated utils that drifted — **fixed:** use `@diet-tracker/core`; see `docs/DECISIONS.md`
- Migration code for schema already applied in the user's vault
- Wrapper functions used once
- CSS offset pairs (+20 / -20) compensating for layout mistakes — fix layout instead
- "Legacy" comments on code written last week
- Modals/components that duplicate 80% of another modal
- Settings keys never read
- README/MCP docs describing removed env vars or paths

---

## Deletion policy (pre-1.0)

Same as `.cursor/rules/research-vibecode.mdc`:

```
Delete → grep repo (src/, mcp-server/, docs/, *.test.ts) → fix call sites → run yarn test → update docs
```

**Never** leave `@deprecated` shims until **manifest.json** reaches **1.0.0** and something external might depend on the old symbol.

**Vault migrations** in `main.ts` / `meals-migration.ts`: keep only while the user's vault can still contain old shapes. When the user confirms migration is done, remove the reader path — don't keep both forever.

---

## Implementation habits

- **Package manager:** `yarn` (not npm).
- **Build:** `yarn build` runs tests first — must pass before claiming done.
- **Deploy:** `yarn deploy` / `yarn release` → vault plugin folder includes bundled `mcp-server/` (dist + prod node_modules) (plugin id `diet-tracker`).
- **Scope:** Obsidian plugin = CSV/JSON in vault; no SQLite; no external DB.
- **UI:** `mountDeleteButton`, `mountLogButton`, `mountIconButton`, `mountOverflowMenu` from `src/ui/diet-actions.ts`; display names via `getIngredientDisplayName()`.
- **MCP:** thin wrapper over `@diet-tracker/core` — **read [`.cursor/skills/diet-tracker-mcp/SKILL.md`](../diet-tracker-mcp/SKILL.md) before any MCP or macro work.** Never recreate `mcp-server/src/utils/`. Always load `ingredient-servings.csv` for macros.

---

## Decision log protocol

When the user states a **durable** requirement, constraint, or architectural choice:

1. Append a row to [`docs/DECISIONS.md`](../../../docs/DECISIONS.md) in the **same PR/change**
2. Use categories: **FR** (functional), **NFR** (non-functional), **TC** (technical constraint)
3. Format: date, category, one-sentence decision, brief rationale

Examples already logged: shared core (TC), macro parity (NFR), MCP thin layer (TC), MCP numbers match UI (FR).

Link new decisions from DEVELOPMENT.md or COMPONENTS.md when they affect layout or workflow.

## When to expand vs cut

**Expand** (new code OK) when:

- Prompt asks for a feature
- Test covers a real bug that came back twice
- Duplication would cause plugin/MCP macro mismatch — fix in `packages/diet-core/`, not MCP utils
- Agent editing `mcp-server/src/utils/` or reimplementing servings math — redirect to core + MCP skill

**Cut** (prefer delete) when:

- Feature was tried and superseded in the same research arc
- Code exists only for a renamed concept's old name
- Documentation describes behavior that was intentionally removed
- Abstraction serves one call site

---

## Verification

Before saying "done":

```bash
yarn test
yarn build        # includes build:core + plugin
yarn build:mcp    # if core or MCP index changed
VAULT_PATH=~/Obsidian yarn test:mcp   # MCP stdio smoke test
```

Manual: reload Obsidian after `yarn deploy` for UI/CSS changes.

---

## Documentation

Update in the **same change** when you:

- Add/remove a view, widget, or modal → `docs/COMPONENTS.md`
- Change UI patterns → `docs/DESIGN-SYSTEM.md`
- Change file formats or terminology → `docs/DATA-MODEL.md`
- Change build/deploy/conventions → `docs/DEVELOPMENT.md`
- Durable requirement or architecture choice → `docs/DECISIONS.md`
- User-visible milestone → `CHANGELOG.md` `[Unreleased]`

Don't create new markdown files unless the user asks or the change needs a new stable doc home.

---

## Terminology (current)

- **User-facing:** meal time, entry, planned, logged, Templates, Today, Weight
- **Internal (OK until 1.0 rename pass):** `MealSlot`, `slots[]`, MCP `slotName`, `add_meal_slot`
- Align user-facing copy in one change; align internal names when a dedicated rename prompt comes — don't half-rename across JSON/MCP without a plan.

---

## Anti-patterns (vibe-code smell)

- "We'll deprecate this for now"
- "Legacy support" for code that never shipped to a user
- Copy-paste widget without using shared shell/actions
- New env var for something `settings.ts` already stores
- 4000-line CSS addition when 40 lines and one class would do
- Tests that assert implementation details instead of behavior users care about

When in doubt: **delete, simplify, run tests, deploy.**
