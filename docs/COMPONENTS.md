# Component catalogue

Reference for navigating the plugin codebase. User-facing names in **bold**.

---

## Navigation & shell

| Module | Exports | Role |
|--------|---------|------|
| `src/diet-tracker-nav.ts` | `DIET_TRACKER_NAV_ITEMS`, `renderDietTrackerNav()` | Top nav: Dashboard → Today → … → Weight |
| `src/ui/diet-view-layout.ts` | `mountDietTrackerViewShell()` | Shared layout: nav + padded main region (optional `h1`, fill-height) |

Nav order and view type constants live in `diet-tracker-nav.ts`. Ribbon icon opens **Today** (current diet day); **Open Diet Dashboard** remains in the command palette.

---

## Views (`src/views/`)

Each view extends Obsidian `ItemView` and mounts one widget inside the shared shell.

| View class | View type | Nav label | Widget |
|------------|-----------|-----------|--------|
| `DashboardView` | `diet-tracker-dashboard` | Dashboard | `MonthCalendarWidget`, `PeriodReportWidget` |
| `MealPlannerView` | `diet-tracker-meal-planner` | Today | `MealPlanner` |
| `MealTemplatesView` | `diet-tracker-meal-templates` | Templates | `TemplateBrowser` |
| `IngredientsView` | `diet-tracker-ingredients` | Ingredients | `IngredientsDatabase` |
| `InventoryView` | `diet-tracker-inventory` | Inventory | `InventoryDatabase` |
| `ShoppingView` | `diet-tracker-shopping` | Shopping | `ShoppingListWidget` |
| `TargetPhasesView` | `diet-tracker-target-phases-view` | Targets | `TargetPhasesManager` |
| `WeightView` | `diet-tracker-weight` | Weight | `WeightTrackerWidget` |
| `WeightSidebarView` | `diet-tracker-weight-sidebar` | *(right sidebar only)* | `renderDietWeightPanel` (sidebar mode) |

---

## Widgets (`src/widgets/`)

### `MonthCalendarWidget` — **Dashboard**

Month grid for the current diet month (respects **day rollover** for “today”). **Wk** column shows ISO week numbers; click → weekly review note (folder + filename format in settings, default `Logs/Reviews/week-{YYYY}-W{WW}.md`). Days with a plan file show **bed** (rest) or **dumbbell** (training) from `dayType` in the day JSON. Click a day → **Today** for that date. Prev/next month in the widget header.

### `PeriodReportWidget` — **Dashboard**

Date-range report below the calendar. Week title + ‹ › on one line; **From** / **To** date inputs on the next (defaults to previous ISO week). Shows:

- **Total eaten** | **Avg/day** | **Week weight Δ** | **Targets** (Total / Diff toggle)
- **Macro sources** — top protein/carb/fat contributors by share
- **By day** chart — kcal bars + weight dots (click day band → Today); table with human-readable dates
- **Ingredients eaten** — click name to add to shopping list; cart icon shortcut

Data: day JSON, weights CSV, ingredients + servings, inventory lots, targets. Logic: `period-report.ts`, `macro-contributors.ts`, `buildPeriodChartSeries`.

### `MealPlanner` — **Today**

Daily meal plan and log. Major sections (top to bottom):

1. **Header row** — date navigation, rest/training day type, active target phase, **kcal band chart** (orange eaten, blue planned, green target band) + P/F/C/Fb progress, **mobile:** compact weight strip (`Weight 89.40 kg ▲1.85` or `[Log]`)
2. **Log** — **+ Quick log** button (header); logged meal times (flat list, no card boxes). Logged meal entries have a **box** icon → **Mark as leftover**.
3. **Totals** — eaten / planned / target / projected / remaining grid
4. **Plan** — ghost **+ Meal time** (new slots get current local time); planned meal times (inline name/time edit)

**Quick log** (`QuickLogModal`): log a meal template or ingredient with no meal time. Toggle ingredient/meal, set quantity/servings, time (default now), inventory checkbox → `applyQuickLog`. **Mark as leftover** (`LeftoverModal`): saves the meal as a template (if new) + adds a `leftover` inventory lot with a 2-day reminder.
5. **Footer** — Reload, Export MD

Desktop weight log/trend: **Weight sidebar** (`WeightSidebarView` in right sidebar, opens with Today). Key dependencies: `meals-json`, `macro-calculator`, `log-entry`, `inventory-resolver`, `kcal-day-chart`, `diet-weight-panel`, `TemplateBrowserModal`, modals from `meal-planner-modals.ts`.

### `TemplateBrowser` — **Templates**

Two-column template browser: list + detail/editor. Optional picker mode (`TemplateBrowserModal`) for adding templates to a plan.

### `IngredientsDatabase` — **Ingredients**

Read-only table; add/edit via modals. Servings managed via **Manage log units…** → `ServingsEditorModal`. Fridge icon adds stock in Inventory.

Internal modals: `IngredientFormModal`, `ServingsEditorModal`. Save/payload logic: `src/utils/ingredient-form-save.ts` (custom log units on add).

### `InventoryDatabase` — **Inventory**

Two **tables** (lists with actions are always tables, not bullet lists):

1. **In stock** — all lots with quantity &gt; 0 (Ingredient link → edit modal / ⌘+click Ingredients view, Qty with base subline, actions: remind badge / cart / edit lot / delete)
2. **Missing** — ingredients eaten in the past 7 days or planned in the next 7 days, not in stock (Ingredient, Why, actions: cart / add lot)

Sort by frequency, macro group, or upcoming need. Search filters both tables. Simplified `LotModal` (ingredient, qty, unit, optional remind date). Per-lot **scale** action → `ReconcileLotModal` (actual count + reason: miscount / eaten→log to day / thrown away; uses `reconcileLot` + `appendLoggedSlotToDay`). A review-day banner shows on the **inventory review weekday** (settings). Vault I/O: `inventory-vault.ts`, `src/utils/day-plan-vault.ts`. Core: `inventory-overview.ts`, `inventory-reconcile.ts`, `lot-display.ts`, `shopping-restock.ts`.

### `ShoppingListWidget` — **Shopping**

Toolbar: **From planned (7d)**, **+ Add item**, search. Active shopping list; **Add to inventory** merges into existing lot (same ingredient + unit). Restock log below. Vault I/O: `shopping-vault.ts`.

### `TargetPhasesManager` — **Targets**

Date-ranged macro phases from `targets.csv`. `AddPhaseModal`, `EditPhaseModal`; macro bands via `mountPhaseTargetsForm()` (`phase-targets-form.ts`) — sliders synced to number inputs, live kcal range from P/C/F (4/4/9).

### `WeightTrackerWidget` — **Weight**

Chart (last 10 days), table, log form. `WeightEntryModal` for view/edit existing rows.

---

## UI actions (`src/ui/diet-actions.ts`)

| Function | Icon / style | Use |
|----------|--------------|-----|
| `mountDeleteButton()` | `trash-2` → `trash` on hover, `.diet-btn-icon-danger` | Destructive; always `confirm()` |
| `mountIconButton()` | Lucide via `setIcon`, `.diet-btn-icon` | Edit, duplicate, refresh, … |
| `mountLogButton()` | `utensils`, `.diet-btn-icon-primary` | Log meal / meal time |
| `mountOverflowMenu()` | `more-horizontal` | Secondary row actions (Eat, Delete on parts) |

---

## Modals — meal planner (`src/widgets/meal-planner-modals.ts`)

| Class | Purpose |
|-------|---------|
| `AddMealTimeModal` | Add a **meal time** to the day plan |
| `SaveAsTemplateModal` | Save entry as template |
| (shared) | `setupInlineMealPicker()` — search templates, count, create new meal (meal time **Add meal**) |
| `MoveEntryModal` | Move entry between planned meal times |
| (shared) | `mountServingsInput()` — count field for template pick / grouped meals |
| `LogEntryModal` | Log quantity for a part (optional inventory deduct) |
| `LogAllRemainingModal` | Log all remaining in a meal time |
| `EditLogMealTimeModal` | Edit logged meal time name/time |
| `QuickLogModal` | **Quick log** a meal/ingredient with no meal time (→ `applyQuickLog`) |
| `LeftoverModal` | Mark a logged meal as **leftover** (save template + 2-day reminder lot) |

Also exported: `setupInlineIngredientPicker()` — inline ingredient search when adding parts; optional `onCreate` opens shared `IngredientFormModal` (Plan **+ item** / meal ingredient picker). `setupInlineMealPicker()` — template search + count + **Create "…"** for new grouped meals (Plan **Add meal**).

### Other modals

| File | Class | Purpose |
|------|-------|---------|
| `log-weight-modal.ts` | `LogWeightModal` | Log weight for viewed date from Today |
| `TemplateBrowser.ts` | `TemplateBrowserModal` | Full-screen template picker |

---

## Shared core (`packages/diet-core/` — `@diet-tracker/core`)

Obsidian-free domain logic used by the plugin (esbuild alias) and MCP (bundled). Public API: `packages/diet-core/src/index.ts`.

### Persistence & formats

| Module | Format |
|--------|--------|
| `csv.ts` / `weight-stats.ts` | `weights.csv` parse + pure weight helpers |
| `ingredients-csv.ts` | `ingredients.csv` |
| `ingredient-servings-csv.ts` | `ingredient-servings.csv` |
| `inventory-lots-csv.ts` | `inventory-lots.csv` |
| `inventory-csv.ts` | legacy flat inventory |
| `shopping-list-csv.ts` / `restock-log-csv.ts` | shopping + restock logs |
| `targets-csv.ts` | `targets.csv` |
| `meals-json.ts` | day plans + templates JSON |
| `day-plan-vault.ts` | Day plan paths, month grid, dates-in-month helper |
| `week-review.ts` | ISO week numbers, review path/format from settings tokens |

### Nutrition, planning, reports

`macro-calculator`, `serving-units`, `ingredient-serving-resolver`, `alcohol-calculator`, `macro-calorie-check`, `log-entry`, `inventory-resolver`, `daily-spine`, `meals-migration`, `period-report`, `day-plan-detail`, `coach-context`, etc.

Co-located `*.test.ts` under `packages/diet-core/src/`. Regression: `may26-macro-parity.test.ts` (serving-aware kcal parity).

---

## Plugin adapters (`src/utils/`)

Obsidian-coupled I/O and UI helpers only:

| Module | Role |
|--------|------|
| `vault-files.ts` | Create parent folders, open-or-create vault file |
| `inventory-vault.ts` / `shopping-vault.ts` | Read/write lots, shopping, restock CSVs via vault |
| `weights.ts` | `loadWeightEntries` / `upsertWeightEntry` (re-exports pure helpers from core) |
| `weight-chart.ts` | SVG chart for weight views |
| `ingredient-editor-modal.ts` | Open ingredient edit from period report |
| `mcp-setup.ts` | Claude Desktop / Code MCP config helpers |

Plugin widgets import domain types/functions from `@diet-tracker/core`.

---

## MCP server (`mcp-server/`)

Thin MCP protocol wrapper around `@diet-tracker/core`. Vault read/write, env paths, tool/resource handlers only — **no duplicated calculators**. Built with esbuild (core inlined into `dist/index.js`).

Loads `ingredient-servings.csv` for all macro calls. Paths default from env; when `PLUGIN_DATA_PATH` or plugin `data.json` exists, file paths and daily spine match Obsidian settings.

Notable tools: `get_day_plan`, `add_meal_slot`, `log_entry`, `get_coach_context`, `get_inventory_lots`, weight/target tools.

For `get_day_plan`, **`totals.eatenNumbers`** (numeric) is authoritative for eaten macros; string `totals.eaten` is display-only.

See [mcp-server/README.md](../mcp-server/README.md) and [DECISIONS.md](./DECISIONS.md).

---

## Plugin entry

`main.ts` — registers views, commands, settings tab, `loadSettings()` with migrations (`defaultSlots` → `defaultMealTimes`), `navigateToView()`, pending inventory add handoff between Ingredients and Inventory views.

`src/settings.ts` — `DietTrackerSettingTab`, default paths, `defaultMealTimes`, `dailySpine`.
