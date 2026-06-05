# Decision log

Durable requirements, constraints, and architectural choices for this project.  
When a user or maintainer states something that should outlive a single PR, append an entry here in the same change.

**Categories:** **FR** (functional), **NFR** (non-functional), **TC** (technical constraint)

| Date | Cat | Decision | Rationale |
|------|-----|----------|-----------|
| 2026-05-23 | TC | Domain logic lives in `@diet-tracker/core` (`packages/diet-core`); the Obsidian plugin and MCP server are consumers only. | One source of truth for CSV parsing, macros, logging, and inventory math. |
| 2026-05-23 | NFR | Macro totals, log-entry behavior, and CSV semantics must be identical in the plugin and MCP — no duplicated calculators. | May 2026 MCP kcal drift (missing `ingredient-servings.csv`) showed duplicated logic diverges. |
| 2026-05-23 | TC | MCP server is a thin wrapper: vault I/O, env/config, MCP tool/resource handlers, JSON response shaping only. | Keeps protocol code separate from diet domain; core is bundled via esbuild. |
| 2026-05-23 | FR | MCP tools return the same numbers the Obsidian UI shows for the same vault files. | Agents and users must trust `get_day_plan` / coach context vs Today view. |
| 2026-05-23 | NFR | Lists with row actions use **tables** (e.g. shopping, inventory, period report) — not bullet lists or ad-hoc card rows. | Consistent scan-and-act UX; action columns align across views. |
| 2026-05-23 | FR | Ribbon + **Open Diet day** command open **Today** for the effective diet day (respects rollover). | Daily logging is the primary entry point on desktop and mobile. |
| 2026-05-23 | FR | Desktop weight display lives in a **right sidebar** view; mobile uses a compact strip in Today header only. | Saves header space on phone; keeps weight one click away on desktop. |
| 2026-05-23 | FR | Kcal header shows **eaten** (orange) + **planned** (blue) on a band chart; “left” text is vs **eaten only**. | At-a-glance plan vs consumption without double-counting planned in remaining. |
| 2026-05-23 | NFR | `entry.servings` multiplies macros in `calculateEntryMacros`; part qty inputs stay per-serving (×N badge). | Stable layout when changing meal count. |
| 2026-05-23 | NFR | New planned meal times default to **current local HH:mm** so they sort naturally in the Plan section. | Avoids empty-time slots sinking to the bottom of the list. |
| 2026-06-03 | FR | **Quick log** records a meal/ingredient straight to today with no planned slot; consecutive quick logs append to the same `quickLog: true` slot (latest-logged-slot rule, any time gap). | Fast logging away from home (a beer, a takeaway) without setting up a meal time. |
| 2026-06-03 | FR | Inventory **reconcile** distinguishes *miscount* (number only), *eaten but not logged* (log delta to a chosen day), and *thrown away* (no day entry); it does not re-deduct inventory. | Fixing a count is not the same as accounting for calories. |
| 2026-06-03 | FR | Marking a logged meal as **leftover** saves it as a template (if new) and adds a `state: "leftover"` marker lot with `remind_on` +2 days. | Surfaces leftovers via the existing remind badge and makes them easy to finish from templates. |
| 2026-06-04 | FR | Cooking a meal deducts the **whole batch** from inventory the first time any of it is eaten (meal log **Servings cooked** → `inventoryDeductParts`); eating/throwing the leftover never returns ingredients. Logged calories still reflect only the eaten portion; finishing a leftover logs calories with inventory off. | Ingredients are consumed at cook time, not per bite; avoids leftovers double-deducting stock. |
| 2026-06-03 | TC | Reconcile "eaten" logs go through `appendLoggedSlotToDay` (plugin vault util) into the target day JSON via core `createAdHocLogSlot`. | Keeps arbitrary-day logging out of `MealPlanner`, reuses core slot construction. |

## Template (copy for new entries)

```markdown
| YYYY-MM-DD | FR/NFR/TC | One-sentence decision | Brief rationale |
```

## Related docs

- [DEVELOPMENT.md](./DEVELOPMENT.md) — monorepo layout and build order
- [COMPONENTS.md](./COMPONENTS.md) — where plugin adapters vs core live
- [.cursor/skills/vibecoder/SKILL.md](../.cursor/skills/vibecoder/SKILL.md) — decision log protocol for agents
- [.cursor/skills/diet-tracker-mcp/SKILL.md](../.cursor/skills/diet-tracker-mcp/SKILL.md) — MCP + servings/units protocol
