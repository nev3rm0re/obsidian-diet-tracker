# Diet Tracker MCP Server

MCP (Model Context Protocol) server that exposes diet tracking tools to Claude Desktop, Claude Code, and other MCP-compatible clients.

## Features

- **Meal Planning**: Create, view, and log meals with automatic macro calculation
- **Macro Calculator**: Calculate nutritional values from your ingredients database
- **Weight Tracking**: Log and retrieve weight history with rolling averages
- **Target Management**: Set and track macro targets for different phases (cut, bulk, etc.)
- **Inventory Awareness**: Track ingredient inventory

## Installation

```bash
cd mcp-server
yarn install
yarn build
```

## Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `VAULT_PATH` | `~/Obsidian` | Path to your Obsidian vault |
| `INGREDIENTS_PATH` | `Persona/Diet/ingredients.csv` | Relative path to ingredients database |
| `MEALS_BASE_PATH` | `Persona/Diet/days` | Relative path to meal plan directory |
| `TARGETS_PATH` | `Persona/Diet/targets.csv` | Relative path to targets file |
| `WEIGHTS_PATH` | `Persona/Diet/weights.csv` | Relative path to weights file |
| `INVENTORY_PATH` | `Persona/Diet/inventory.csv` | Relative path to inventory file |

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
Get meal plan for a specific date with calculated macros.

```
Arguments:
  date: string (optional) - Date in YYYY-MM-DD format. Defaults to today.
```

#### `add_meal_slot`
Add a new meal slot to a day's plan.

```
Arguments:
  date: string (optional) - Date in YYYY-MM-DD format
  name: string (required) - Slot name (e.g., "Breakfast", "Lunch")
  plannedTime: string (optional) - Planned time (e.g., "08:30")
```

#### `add_meal_to_slot`
Add a meal with ingredients to a slot.

```
Arguments:
  date: string (optional)
  slotName: string (required) - Name of the slot
  mealName: string (required) - Name for the meal
  parts: array (required) - List of ingredients:
    - ingredient: string - Must match ingredients database
    - quantity: number
    - unit: string (optional)
```

#### `log_meal_slot`
Mark a meal slot as eaten/logged.

```
Arguments:
  date: string (optional)
  slotName: string (required)
  time: string (optional) - Defaults to current time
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

## Resources

The server also exposes these read-only resources:

- `diet://ingredients` - Full ingredients database
- `diet://targets` - All target phases
- `diet://today` - Today's meal plan

## Example Usage

With Claude Desktop or Code, you can now say things like:

- "What's my meal plan for today?"
- "Add a breakfast slot at 8am with 4 eggs and 2 slices of toast"
- "Log my breakfast"
- "What are my macro targets?"
- "Create a new cutting phase with 2500 kcal and 180g protein"
- "Log my weight at 86.5 kg"
- "Calculate macros for 200g chicken breast and 150g rice"
- "Add Greek yogurt to ingredients - 100g has 97 kcal, 9g protein, 5g fat, 3.6g carbs"
- "Update chicken breast to 165 kcal per 100g"
- "What ingredients do I have with chicken in the name?"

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
