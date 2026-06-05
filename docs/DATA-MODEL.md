# Data model & vault files

All persistent data lives in the Obsidian vault as CSV or JSON. Paths are configurable in **Settings → Diet Tracker** (defaults below).

---

## Terminology

| User-facing | Code / JSON | Notes |
|-------------|-------------|-------|
| **Meal time** | `MealSlot`, `slots[]` | Named block in a day (Breakfast, Morning shake, …) |
| Entry | `SlotEntry`, `entries[]` | One planned or logged item inside a meal time |
| Grouped meal entry | `type: "meal"` | Multiple parts under one name; optional `servings` multiplies **macros** (part quantities are per single serving) |
| Single ingredient entry | `type: "ingredient"` | One part (banana, beer, …) |
| Planned | `status: "planned"` | Counts toward **Planned** totals |
| Logged | `status: "logged"` | Counts toward **Eaten**; appears in Log section |
| Quick log | `status: "logged"`, `quickLog: true` | Ad-hoc logged meal time from **Quick log**; consecutive quick logs append here |

Pre-1.0: internal names (`MealSlot`, MCP `add_meal_slot`, `slotName`) are intentionally unchanged; UI says **meal time**.

---

## Diet day vs calendar day

**Settings → Diet day ends at** (default `04:00`, local time). Between midnight and that time, Plan opens on the **previous calendar day** so a 1:00 snack logs to the same diet day as dinner. Use `00:00` to disable (strict calendar midnight). Day plan files still use `YYYY-MM-DD` (local date keys via `src/utils/diet-day.ts`).

Logged times in that window show as **`HH:MM +1`** (next calendar morning) and sort **after** evening entries (e.g. `22:00` … `23:30` … `00:41 +1`).

---

## Day plan — `{mealsBasePath}/YYYY-MM-DD.json`

```json
{
  "date": "2026-05-23",
  "dayType": "rest",
  "slots": [
    {
      "id": "…",
      "name": "Breakfast",
      "status": "planned",
      "plannedTime": "10:00",
      "entries": [
        {
          "id": "…",
          "type": "meal",
          "name": "Breakfast",
          "servings": 1,
          "show": true,
          "parts": [
            { "ingredient": "egg_whole_large", "quantity": 4, "unit": "1egg", "plannedTotal": 4 }
          ]
        }
      ]
    }
  ],
  "storedTargets": { "phase": "Recomp", "kcal": { "min": 3300, "max": null }, … }
}
```

- **Legacy:** old files may have `meals[]` per slot; `meals-migration.ts` converts to `entries[]` on load and strips `meals` on save.
- **Logging:** partial logs reduce `quantity`; full log moves consumption to Log section (30-minute merge window for ad-hoc logs).
- **Cooked batch:** the meal log modal has a **Servings cooked** field. Cooking uses all the ingredients, so when you eat part of a bigger batch the whole batch leaves inventory at log time (`applyLogEntry`'s `inventoryDeductParts` override = recipe × servings cooked), while the logged calories reflect only what was eaten. Leftovers eaten later add calories only — ingredients never come back.
- **Quick log:** `applyQuickLog` (core) logs a meal/ingredient with no planned slot. It appends to the latest logged slot when that slot has `quickLog: true`, otherwise it creates a new `quickLog` slot named "Quick log". Triggered from the **+ Quick log** button in the Log section.
- **Inventory adjustment:** reconciling a lot as *eaten but not logged* appends a logged slot named "Inventory adjustment" to the chosen day (`src/utils/day-plan-vault.ts → appendLoggedSlotToDay`). Inventory is not re-deducted (the lot count was already corrected).
- **Export MD:** includes both plan and log with macro tables.

Default base path: `Persona/Diet/days/`

---

## Meal templates — `meal-templates.json`

```json
{
  "templates": [
    { "id": "…", "name": "breakfast", "parts": [ … ] }
  ]
}
```

Default: `Persona/Diet/meal-templates.json`

---

## Ingredients — `ingredients.csv`

Columns (in order):

`ingredient`, `unit`, `kcal`, `protein_g`, `fat_g`, `carbs_g`, `fiber_g`, `notes`, `skip_use_first`, `nutrition_base`, `nutrition_per`, `default_serving_id`, `abv_pct`, `display_name`

- **nutrition_base** / **nutrition_per**: macros are per this amount of g or ml (usually 100).
- **abv_pct**: alcohol by volume for ml-based liquids.
- **unit**: legacy display string; new rows use `100g` / `100ml`.
- **display_name**: primary UI label.

Default: `Persona/Diet/ingredients.csv`

---

## Ingredient servings — `ingredient-servings.csv`

Custom log units per ingredient (can, pouch, slice, …) with gram/ml equivalents.

Default: `Persona/Diet/ingredient-servings.csv`

Global `g` and `ml` servings are implicit; custom rows reference `ingredient` id.

---

## Inventory lots — `inventory-lots.csv`

Lot-based stock: **ingredient + quantity + unit** (e.g. 6 pouches, 0.75 pack). Fractional quantity means an open lot. Optional **`remind_on`** (YYYY-MM-DD) for reminders. `state` is usually `closed`; **`leftover`** lots come from the Today **Mark as leftover** action.

Default: `Persona/Diet/inventory-lots.csv`

Restock from shopping merges into an existing lot when ingredient + unit match.

- **Reconcile** (scale action on a lot, surfaced on the inventory review weekday): set the real count and pick why it changed — *miscount* (number only), *eaten but not logged* (logs the delta to a chosen day), or *thrown away* (no day entry). See `reconcileLot` in `@diet-tracker/core`.
- **Leftover:** marking a logged meal as leftover saves it as a template (if new) and adds an unlinked `state: "leftover"` marker lot (`unit: "serving"`) with `remind_on` set 2 days out, so it surfaces with the remind badge. The marker deducts no ingredients — the whole batch already left stock at log time (Servings cooked). Finish a leftover by re-logging the saved template with the inventory checkbox **off**.

---

## Day plan presets — `day-plan-presets.json`

Reusable planned meal-time templates (e.g. Rest day, Training day). Applied from Today via **Insert plan**.

Default: `Persona/Diet/day-plan-presets.json`

---

## Shopping list — `shopping-list.csv`

Items to buy before restocking inventory.

| Column | Meaning |
|--------|---------|
| `id` | Unique row id (`shop-…`) |
| `ingredient_id` | Ingredient link |
| `quantity` | Count to buy |
| `unit` | Serving/container id |
| `added_date` | ISO date added |
| `notes` | Optional |

Default: `Persona/Diet/shopping-list.csv`

Adding the same ingredient + unit merges quantities.

---

## Restock log — `restock-log.csv`

History of purchases moved into inventory from the shopping list.

| Column | Meaning |
|--------|---------|
| `id` | Unique row id (`restock-…`) |
| `ingredient_id` | Ingredient link |
| `quantity` | Amount bought |
| `unit` | Serving id |
| `restocked_at` | Local datetime (`YYYY-MM-DDTHH:mm:ss`) |
| `lot_id` | Created `inventory-lots.csv` row |
| `notes` | Optional |

Default: `Persona/Diet/restock-log.csv`

---

## Target phases — `targets.csv`

Date-ranged phases with rest/training day types and min/max macro targets (kcal, protein, fat, carbs, fiber). Active phase resolved by date + day type.

Default: `Persona/Diet/targets.csv`

---

## Weights — `weights.csv`

```
date,weight_kg,time,notes
2026-05-23,85.95,protocol,
```

- **time**: `protocol` (morning weigh-in) or `HH:MM`
- Weights displayed to **2** decimal places

Default: `Persona/Diet/weights.csv`

---

## Plugin settings — `.obsidian/plugins/diet-tracker/data.json`

Stored by Obsidian `saveData()`:

- File paths (see README)
- `defaultMealTimes` — suggested names/times for new days
- `dailySpine` — one-click insert config (morning shake, breakfast template, evening shake)

Migration on load: old `defaultSlots` → `defaultMealTimes`.

---

## Macro totals (Today)

| Row | Meaning |
|-----|---------|
| **Target** | Active phase range for selected day type |
| **Eaten** | Sum of logged meal times (shown entries) |
| **Planned** | Sum of planned meal times (shown entries) |
| **Remaining** | Target minus eaten minus planned |

Alcohol grams included in totals; shown inline in carbs column when non-zero.

---

## MCP access

The MCP server reads the same files (env vars mirror settings paths). Plugin id folder: `diet-tracker` (not `obsidian-diet-tracker`).

`PLUGIN_DATA_PATH` default:

`{VAULT_PATH}/.obsidian/plugins/diet-tracker/data.json`
