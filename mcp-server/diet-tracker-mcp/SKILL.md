---
name: diet-tracker-mcp
description: >-
  Use when the diet-tracker MCP server is connected. Log meals, read day plans,
  coach on macros and targets, and interpret ingredient quantities — via MCP
  tools and resources only. Never hand-calculate macros or read vault files
  directly.
---

# Diet Tracker MCP

The **diet-tracker** MCP server is the only interface to the user's diet data. Use its tools and resources; do not guess numbers from memory or recompute macros yourself.

**Setup:** Obsidian → Settings → Diet Tracker → AI / MCP Setup, or `MCP-SETUP.md` in the plugin folder.

---

## Session start

1. Call **`get_coach_context`** (or read **`diet://coach-context`**) for today, recent history, targets, and weight trend.
2. For one date only, **`get_day_plan`** with `date: YYYY-MM-DD` is enough.

Before stating eaten calories or macros, call one of those tools — do not infer from earlier messages.

---

## Macro totals — authoritative fields

From **`get_day_plan`**, **`get_coach_context`**, or **`diet://today`** / **`diet://coach-context`**:

| Field | Use |
|-------|-----|
| **`totals.eatenNumbers`** | **Authoritative** eaten kcal, protein, fat, carbs, fiber (numbers). Same as Obsidian **Today**. |
| `totals.projectedNumbers` | Planned-but-not-yet-eaten remainder for the day |
| `totals.eaten` | Human-readable strings only — **do not sum, parse, or quote as totals** |

When the user asks “how much have I eaten today?”, cite **`totals.eatenNumbers.kcal`** (and other fields as needed).

---

## Units on meal parts

Day plan entries use **parts**: `{ ingredient, quantity, unit }`.

- **`unit` is a serving id**, not always `g` or `ml` (e.g. `slice`, `can`, `glass`, `scoop`, `100g`, `large_egg`).
- Valid ids for an ingredient: **`get_ingredient_servings`** with `ingredient`, or resource **`diet://ingredient-servings`**.
- **`get_day_plan`** and **`calculate_macros`** already apply servings server-side. Use their totals — do not multiply parts against **`get_ingredients`** by hand.

If totals look implausibly low on a full day, you are probably ignoring custom units — call **`get_day_plan`** again and use **`totals.eatenNumbers`**.

When logging or editing meals, pick **`unit`** from **`get_ingredient_servings`** for that ingredient (or `g` / `ml` when listed).

---

## Tools (by goal)

| Goal | Tool / resource |
|------|-----------------|
| Coach overview | `get_coach_context`, `diet://coach-context` |
| One day's plan + macros | `get_day_plan`, `diet://today` |
| Ingredient nutrition | `get_ingredients`, `diet://ingredients` |
| Valid log units per ingredient | `get_ingredient_servings`, `diet://ingredient-servings` |
| Hypothetical macro check | `calculate_macros` |
| Log something eaten | `log_entry`, `log_meal_slot` (time defaults to meal time `plannedTime`) |
| Preview inventory impact | `preview_log_inventory` |
| Add meal time or meal | `add_meal_slot`, `add_meal_to_slot`, `add_ingredient_to_slot` |
| Apply day template | `get_day_plan_presets`, `apply_day_plan_preset`, `diet://day-plan-presets` |
| Edit / remove meals | `update_meal`, `update_meal_part`, `remove_meal_part`, `delete_meal`, `delete_slot` |
| Targets for a date | `get_targets`, `diet://targets` |
| Weight | `get_weight_history`, `log_weight` |
| Period analytics | `get_period_report` |
| Inventory | `get_inventory_lots`, `get_inventory_overview`, `add_inventory_lot`, `update_inventory_lot`, `delete_inventory_lot`, `diet://inventory-lots` |
| Shopping | `get_shopping_list`, `add_to_shopping_list`, `remove_shopping_list_item`, `restock_from_shopping`, `generate_shopping_list_from_plans` |
| Manage ingredients | `add_ingredient`, `update_ingredient`, `delete_ingredient` |

**Always prefer MCP tools** over editing the user's vault. If data you need is not exposed, ask for an MCP extension — do not read or patch vault files yourself.

---

## Terminology (user-facing)

- **Meal time** — a slot in the day plan (Breakfast, Lunch, …); MCP tools may still say `slotName`.
- **Entry** — one logged or planned item in a meal time (single ingredient or grouped meal).
- **Part** — one ingredient line with quantity + unit inside an entry.

---

## Anti-patterns

- Hand-summing kcal from `parts[]` and `get_ingredients` without `get_day_plan` / `calculate_macros`
- Treating every `unit` as grams or milliliters
- Using `totals.eaten` strings as numbers
- Reading or editing vault files when a tool exists
- Stating macro totals without calling `get_day_plan` or `get_coach_context` first

---

## Missing capability?

If you need data or an action that no tool or resource provides, say so — the MCP server should be extended. Do not work around gaps by reading the vault directly.
