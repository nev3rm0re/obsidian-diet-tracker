# Diet Tracker MCP Server

MCP (Model Context Protocol) server that exposes diet tracking tools to **Claude Desktop** and **Claude Code**.

## End users (installed plugin)

If you installed Diet Tracker from Obsidian Community Plugins (or `yarn deploy`), the MCP server is bundled at:

`.obsidian/plugins/diet-tracker/mcp-server/`

**Setup:** Obsidian → **Settings → Diet Tracker → AI / MCP Setup**, or read `MCP-SETUP.md` in the plugin folder.

**Claude agent skill:** [`diet-tracker-mcp/SKILL.md`](./diet-tracker-mcp/SKILL.md) (tool-only instructions for connected agents). Install guide: [`diet-tracker-mcp/SKILL.example.md`](./diet-tracker-mcp/SKILL.example.md).

No separate `yarn install` required — production dependencies ship in the release zip.

---

## Developers (this repo)

```bash
yarn install
yarn build:mcp    # from repo root — esbuild bundle with @diet-tracker/core
```

Domain logic lives in `packages/diet-core/` — the MCP server imports `@diet-tracker/core` and bundles it into `dist/index.js`. Do not add duplicate calculators under `mcp-server/src/`.

Or from repo root: `yarn build:all` / `yarn release`.

## Features

- **Meal Planning**: Create, view, and log meals with automatic macro calculation
- **Macro Calculator**: Calculate nutritional values from your ingredients database
- **Weight Tracking**: Log and retrieve weight history with rolling averages
- **Target Management**: Set and track macro targets for different phases (cut, bulk, etc.)
- **Inventory Awareness**: Track ingredient inventory

## Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `VAULT_PATH` | `~/Obsidian` | Path to your Obsidian vault |
| `INGREDIENTS_PATH` | `Persona/Diet/ingredients.csv` | Relative path to ingredients database |
| `INGREDIENT_SERVINGS_PATH` | `Persona/Diet/ingredient-servings.csv` | Custom log units (slice, can, glass, …) — **required for correct macros** |
| `MEALS_BASE_PATH` | `Persona/Diet/days` | Relative path to meal plan directory |
| `TARGETS_PATH` | `Persona/Diet/targets.csv` | Relative path to targets file |
| `WEIGHTS_PATH` | `Persona/Diet/weights.csv` | Relative path to weights file |
| `INVENTORY_LOTS_PATH` | `Persona/Diet/inventory-lots.csv` | Inventory lots linked to ingredients |
| `PLUGIN_DATA_PATH` | `{VAULT_PATH}/.obsidian/plugins/diet-tracker/data.json` | Plugin settings JSON (daily spine, paths). Override if your plugin data lives elsewhere. |

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "diet-tracker": {
      "command": "node",
      "args": ["/Users/YOUR_USERNAME/Projects/obsidian-diet-tracker/mcp-server/dist/index.js"],
      "env": {
        "VAULT_PATH": "/Users/YOUR_USERNAME/Obsidian"
      }
    }
  }
}
```

### Claude Code / Cursor

Add to your workspace's `.cursor/mcp.json` or global MCP config:

```json
{
  "mcpServers": {
    "diet-tracker": {
      "command": "node",
      "args": ["./mcp-server/dist/index.js"],
      "env": {
        "VAULT_PATH": "/Users/YOUR_USERNAME/Obsidian"
      }
    }
  }
}
```

## Available Tools

### Meal Planning

#### `get_day_plan`
Get meal plan for a specific date with calculated macros (uses `ingredient-servings.csv` via `@diet-tracker/core`).

**Totals:** use `totals.eatenNumbers` for numeric eaten macros (matches Obsidian Today). `totals.eaten` is formatted strings for display.

```
Arguments:
  date: string (optional) - Date in YYYY-MM-DD format. Defaults to today.
```

#### `add_meal_slot`
Add a new **meal time** to a day's plan.

```
Arguments:
  date: string (optional) - Date in YYYY-MM-DD format
  name: string (required) - Meal time name (e.g., "Breakfast", "Lunch")
  plannedTime: string (optional) - Planned time (e.g., "08:30")
```

#### `add_meal_to_slot`
Add a meal entry (grouped ingredients) to a planned slot. Backward-compatible alias for creating a `type: "meal"` entry.

```
Arguments:
  date: string (optional)
  slotName: string (required) - Name of the slot
  mealName: string (required) - Name for the entry
  parts: array (required) - List of ingredients:
    - ingredient: string - Must match ingredients database
    - quantity: number
    - unit: string (optional)
```

#### `add_ingredient_to_slot`
Add a single-ingredient entry (banana, cola, etc.) to a planned slot.

```
Arguments:
  date, slotName or slotId
  ingredient: string (required)
  quantity: number (required)
  unit: string (optional)
  name: string (optional) - Display name
```

#### `log_entry`
Log partial or full quantity from a planned entry. Uses the 30-minute merge rule: consumption merges into the most recent log slot within 30 minutes, otherwise creates a new ad-hoc log slot.

```
Arguments:
  date, slotId or slotName
  entryId or entryName
  partIndex: number (optional) - For meal entries, log one part
  quantity: number (optional) - Defaults to remaining
  time: string (optional)
  updateInventory: boolean (optional, default true)
```

#### `move_entry`
Move a planned entry to another planned slot or a new slot.

```
Arguments:
  date, fromSlotId/fromSlotName, entryId/entryName
  toSlotId, toSlotName, or newSlotName
```

#### `update_slot`
Rename a slot or change planned/logged time.

```
Arguments:
  date, slotId or slotName
  newName, plannedTime, loggedAt (optional)
```

#### `log_meal_slot`
Log all remaining entries in a planned slot at once (shortcut). Same merge and inventory behavior as `log_entry`.

```
Arguments:
  date: string (optional)
  slotName or slotId
  time: string (optional) - Defaults to current time
  updateInventory: boolean (optional, default true)
```

#### `set_day_type`
Set whether a day is a rest day or training day.

```
Arguments:
  date: string (optional)
  dayType: "rest" | "training" (required)
```

#### `update_meal`
Update an existing meal by replacing its ingredients.

```
Arguments:
  date: string (optional)
  slotName: string (required) - Slot containing the meal
  mealName: string (required) - Meal to update
  newParts: array (required) - New ingredients list
```

#### `update_meal_part`
Update a specific ingredient in a meal.

```
Arguments:
  date: string (optional)
  slotName: string (required)
  mealName: string (required)
  ingredient: string (required) - Ingredient to update
  quantity: number (required) - New quantity
  unit: string (optional) - New unit
```

#### `remove_meal_part`
Remove an ingredient from a meal.

```
Arguments:
  date: string (optional)
  slotName: string (required)
  mealName: string (required)
  ingredient: string (required) - Ingredient to remove
```

#### `delete_meal`
Delete an entire meal from a slot.

```
Arguments:
  date: string (optional)
  slotName: string (required)
  mealName: string (required)
```

#### `delete_slot`
Delete an entire meal slot.

```
Arguments:
  date: string (optional)
  slotName: string (required)
```

### Ingredients & Macros

#### `get_ingredients`
List all ingredients from the database.

```
Arguments:
  search: string (optional) - Filter ingredients by name
```

#### `get_ingredient_servings`
List log units (servings) per ingredient — slice, can, scoop, 100g, etc. Each row maps quantity to grams or milliliters.

```
Arguments:
  ingredient: string (optional) - Filter by ingredient id or substring
```

Resource: `diet://ingredient-servings`

#### `add_ingredient`
Add a new ingredient to the database.

```
Arguments:
  name: string (required) - Ingredient name
  unit: string (required) - Base unit (e.g., "100g", "1 large egg", "1 can")
  kcal: number (optional) - Calories per unit
  protein: number (optional) - Protein in grams per unit
  fat: number (optional) - Fat in grams per unit
  carbs: number (optional) - Carbohydrates in grams per unit
  fiber: number (optional) - Fiber in grams per unit
  notes: string (optional) - Notes about the ingredient
```

#### `update_ingredient`
Update an existing ingredient in the database.

```
Arguments:
  name: string (required) - Ingredient name to update (exact match)
  unit: string (optional) - New base unit
  kcal: number (optional) - New calories per unit
  protein: number (optional) - New protein per unit
  fat: number (optional) - New fat per unit
  carbs: number (optional) - New carbs per unit
  fiber: number (optional) - New fiber per unit
  notes: string (optional) - New notes
```

#### `delete_ingredient`
Delete an ingredient from the database.

```
Arguments:
  name: string (required) - Ingredient name to delete (exact match)
```

#### `calculate_macros`
Calculate macros for a list of ingredients.

```
Arguments:
  parts: array (required)
    - ingredient: string
    - quantity: number
    - unit: string (optional)
```

### Targets

#### `get_targets`
Get macro targets for a specific date.

```
Arguments:
  date: string (optional)
```

#### `get_coach_context`
Single bootstrap snapshot for diet coaching. Returns active targets, weight trends, diet history (with logged meals per day), today's full plan, daily spine config, and training-day status. Prefer this over calling `get_targets`, `get_day_plan`, and `get_weight_history` separately at session start.

```
Arguments:
  date: string (optional) - Anchor date (YYYY-MM-DD). Defaults to today.
  history_days: number (optional) - Days of diet/weight history (1-14). Defaults to 7.
```

Response shape (top-level keys):

| Key | Contents |
|-----|----------|
| `anchorDate` | Anchor date for the snapshot |
| `generatedAt` | ISO timestamp |
| `targets` | Active phase + rest/training target bands |
| `weight` | Entries in window, latest, delta vs yesterday, 7d/14d averages, missed weigh-ins |
| `dietHistory` | Per-day summaries: totals, gap to targets, `logged` slots (what was eaten), `planned` slots |
| `today` | Full day plan (same detail as `get_day_plan`) + `isTrainingDay`, `activeTargets`, `spineStatus` |
| `spine` | Configured daily spine items + breakfast template name |

Also available as resource `diet://coach-context` (defaults: today, 7 days history).

#### `set_targets`
Create a new target phase.

```
Arguments:
  phaseName: string (required) - e.g., "Cut", "Bulk"
  startDate: string (optional) - Defaults to today
  restDay: object (required) - Rest day targets
  trainingDay: object (required) - Training day targets
```

#### `end_target_phase`
End the current active target phase.

```
Arguments:
  endDate: string (optional) - Defaults to today
```

### Weight

#### `log_weight`
Log a weight measurement.

```
Arguments:
  weight_kg: number (required)
  date: string (optional)
  time: string (optional) - Defaults to "protocol"
  notes: string (optional)
```

#### `get_weight_history`
Get weight history with rolling average.

```
Arguments:
  days: number (optional) - Defaults to 30
```

### Inventory Lots

#### `get_inventory_lots`
Get inventory lots, optionally filtered.

```
Arguments:
  ingredient_id: string (optional) - Filter by ingredient
  remind_due: boolean (optional) - Only lots with remind_on on or before today
  in_stock_only: boolean (optional) - Exclude zero-quantity lots (default true)
```

Returns `{ count, total_in_file, in_stock_count, filter, lots[] }`.

#### `get_inventory_overview`
Dashboard view: in-stock lots plus common missing items (used or planned in recent days).

```
Arguments:
  sort: "frequency" | "macro" | "upcoming" (optional) - Default frequency
  days: number (optional) - Lookback/lookahead window (default 7)
```

#### `add_inventory_lot`
Add a new inventory lot.

```
Arguments:
  ingredient_id: string (required)
  quantity: number (required)
  unit: string (required)
  label: string (optional) - Defaults from ingredient id
  notes: string (optional)
  remind_on: string (optional) - YYYY-MM-DD reminder for fractional/open lots
```

#### `update_inventory_lot`
Update an existing lot by ID.

```
Arguments:
  id: string (required)
  ingredient_id, quantity, unit, label, notes, remind_on (optional)
```

#### `delete_inventory_lot`
Delete a lot by ID.

```
Arguments:
  id: string (required)
```

#### `preview_log_inventory`
Preview inventory deductions for logging (no writes).

```
Arguments:
  date: string (optional)
  slotId or slotName (required)
  entryId or entryName (optional) - Omit to preview whole slot
  partIndex, quantity (optional)
```

#### `link_lot_to_ingredient`
Link a lot to an ingredient ID.

```
Arguments:
  id: string (required)
  ingredient_id: string (required)
```

### Shopping

#### `get_shopping_list`
Get current shopping list items.

#### `add_to_shopping_list`
Add or merge quantity for an ingredient.

```
Arguments:
  ingredient_id, quantity, unit (required)
  notes: string (optional)
```

#### `remove_shopping_list_item`
Remove item by shopping list id.

```
Arguments:
  id: string (required)
```

#### `restock_from_shopping`
Move shopping item into inventory (merges same ingredient+unit lots).

```
Arguments:
  id: string (required) - Shopping list item id
  label: string (optional) - Lot label override
```

#### `generate_shopping_list_from_plans`
Build items from planned meals in a date range and merge into the list.

```
Arguments:
  start, end: string (required) - YYYY-MM-DD
```

### Day plan presets

#### `get_day_plan_presets`
List rest/training day plan templates.

#### `apply_day_plan_preset`
Insert preset meal times into a day plan.

```
Arguments:
  date, presetId: string (required)
  replaceExisting: boolean (optional) - Remove planned slots first (keeps logged)
```

Resource: `diet://day-plan-presets`

### Reporting

#### `get_period_report`
Period summary with daily eaten macros, weight trend, ingredient usage, and macro contributors.

```
Arguments:
  start, end: string (required) - YYYY-MM-DD
```

Returns `{ report, contributors }` where `contributors` lists top protein/carb/fat sources.

## Resources

The server also exposes these read-only resources:

- `diet://ingredients` - Full ingredients database
- `diet://targets` - All target phases
- `diet://inventory-lots` - All inventory lots
- `diet://today` - Today's meal plan
- `diet://coach-context` - Coach bootstrap snapshot (targets, history, spine)
- `diet://day-plan-presets` - Rest/training day plan templates

## Example Usage

With Claude Desktop or Code, you can now say things like:

- "What's my meal plan for today?"
- "Give me my coach context" / invoke coach skill (uses `get_coach_context`)
- "Add a breakfast slot at 8am with 4 eggs and 2 slices of toast"
- "Log my breakfast"
- "What are my macro targets?"
- "Create a new cutting phase with 2500 kcal and 180g protein"
- "Log my weight at 86.5 kg"
- "Calculate macros for 200g chicken breast and 150g rice"
- "Add Greek yogurt to ingredients - 100g has 97 kcal, 9g protein, 5g fat, 3.6g carbs"
- "Update chicken breast to 165 kcal per 100g"
- "What ingredients do I have with chicken in the name?"
- "What's expiring in my inventory?"
- "Add an open lot of greek_yogurt_light_hacendado, 800g, opened 3 days ago, 3 days shelf life"

## Development

```bash
# Watch mode
yarn tsc --watch

# Run directly
yarn dev
```

## Troubleshooting

### Server not connecting

1. Check the path to `dist/index.js` is correct
2. Ensure `VAULT_PATH` points to your Obsidian vault
3. Check Claude's MCP logs for errors

### Ingredients not found

Make sure ingredient names match exactly between your meal parts and the ingredients database.

### Files not syncing

The MCP server writes directly to your vault filesystem. If using Obsidian Sync, changes should sync automatically when Obsidian is open. For standalone use without Obsidian running, files will sync on next Obsidian launch.
