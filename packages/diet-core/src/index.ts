// CSV & data models
export * from "./macro-targets";
export * from "./csv";
export * from "./ingredients-csv";
export * from "./ingredient-servings-csv";
export * from "./ingredient-normalize";
export * from "./targets-csv";
export * from "./inventory-csv";
export * from "./inventory-lots-csv";
export * from "./shopping-list-csv";
export * from "./restock-log-csv";

// Serving units & macros
export * from "./serving-units";
export * from "./ingredient-serving-resolver";
export * from "./part-unit-control";
export * from "./part-unit-migration";
export * from "./alcohol-calculator";
export * from "./macro-calculator";
export * from "./macro-calorie-check";

// Day plans & logging
export * from "./meals-json";
export * from "./meals-migration";
export * from "./meal-servings";
export * from "./log-entry";
export * from "./diet-day";
export * from "./daily-spine";
export * from "./day-plan-vault";

// Inventory
export * from "./inventory-resolver";
export * from "./inventory-migration";
export * from "./inventory-overview";
export * from "./inventory-reconcile";
export * from "./lot-display";
export * from "./shopping-restock";

// Weight & reports
export * from "./weight-stats";
export * from "./weight-range";
export * from "./period-targets";
export * from "./period-report";
export * from "./date-range";
export * from "./week-review";
export * from "./date-format";
export * from "./macro-contributors";
export { buildPeriodChartSeries } from "./macro-contributors";
export * from "./shopping-list-builder";
export * from "./day-plan-presets";
export * from "./kcal-day-chart";

// Ingredients UI helpers (no Obsidian)
export * from "./ingredient-display";
export * from "./ingredient-form-save";

// Day plan detail (shared by MCP; pure formatting)
export * from "./day-plan-detail";
export * from "./coach-context";
