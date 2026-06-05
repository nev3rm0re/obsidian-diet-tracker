import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
	CallToolRequestSchema,
	ListToolsRequestSchema,
	ListResourcesRequestSchema,
	ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import * as fs from "fs/promises";
import { readFileSync } from "fs";
import * as path from "path";

import type {
	DayPlan,
	DayType,
	Ingredient,
	MealPart,
	MealSlot,
	SlotEntry,
	TargetPhase,
	WeightEntry,
	MacroTargets,
	InventoryLot,
	IngredientServingRow,
	DailySpineConfig,
	InventorySortMode,
} from "@diet-tracker/core";
import {
	parseIngredientsCSV,
	formatIngredientsCSV,
	parseDayPlan,
	formatDayPlan,
	parseTargetsCSV,
	formatTargetsCSV,
	findActiveTargets,
	findActivePhaseRow,
	parseWeightCSV,
	formatWeightCSV,
	parseInventoryLotsCSV,
	formatInventoryLotsCSV,
	generateLotId,
	computeUrgency,
	calculatePartMacros,
	calculateEntryMacros,
	calculateSlotMacros,
	calculateDayTotals,
	formatMacros,
	emptyMacros,
	addMacros,
	createMealSlot,
	createSlotEntry,
	entryFromIngredient,
	generateId,
	applyLogEntry,
	applyLogAllRemainingInSlot,
	moveEntry,
	buildDayPlanDetail,
	buildCoachContext,
	parseIngredientServingsCSV,
	DEFAULT_DAILY_SPINE,
	parseShoppingListCSV,
	formatShoppingListCSV,
	mergeShoppingListItem,
	parseRestockLogCSV,
	formatRestockLogCSV,
	parseDayPlanPresets,
	formatDayPlanPresets,
	applyDayPlanPreset,
	parseMealTemplates,
	buildInventoryOverview,
	buildShoppingListFromPlans,
	mergeShoppingListItems,
	restockFromShoppingItem,
	buildPeriodReport,
	buildMacroContributors,
	previewEntryInventoryChanges,
	previewSlotInventoryChanges,
	formatInventoryChange,
	listDatesInclusive,
} from "@diet-tracker/core";

// Configuration from environment
const VAULT_PATH = process.env.VAULT_PATH || process.env.HOME + "/Obsidian";
const PLUGIN_DATA_PATH = process.env.PLUGIN_DATA_PATH;

interface VaultPaths {
	ingredientsFilePath: string;
	ingredientServingsFilePath: string;
	mealsBasePath: string;
	targetsFilePath: string;
	weightsFilePath: string;
	inventoryLotsFilePath: string;
	shoppingListFilePath: string;
	restockLogFilePath: string;
	dayPlanPresetsFilePath: string;
	mealTemplatesPath: string;
}

function resolveVaultPaths(): VaultPaths {
	const defaults: VaultPaths = {
		ingredientsFilePath: process.env.INGREDIENTS_PATH || "Persona/Diet/ingredients.csv",
		ingredientServingsFilePath:
			process.env.INGREDIENT_SERVINGS_PATH || "Persona/Diet/ingredient-servings.csv",
		mealsBasePath: process.env.MEALS_BASE_PATH || "Persona/Diet/days",
		targetsFilePath: process.env.TARGETS_PATH || "Persona/Diet/targets.csv",
		weightsFilePath: process.env.WEIGHTS_PATH || "Persona/Diet/weights.csv",
		inventoryLotsFilePath: process.env.INVENTORY_LOTS_PATH || "Persona/Diet/inventory-lots.csv",
		shoppingListFilePath: process.env.SHOPPING_LIST_PATH || "Persona/Diet/shopping-list.csv",
		restockLogFilePath: process.env.RESTOCK_LOG_PATH || "Persona/Diet/restock-log.csv",
		dayPlanPresetsFilePath: process.env.DAY_PLAN_PRESETS_PATH || "Persona/Diet/day-plan-presets.json",
		mealTemplatesPath: process.env.MEAL_TEMPLATES_PATH || "Persona/Diet/meal-templates.json",
	};

	const dataPath =
		PLUGIN_DATA_PATH ??
		path.join(VAULT_PATH, ".obsidian/plugins/diet-tracker/data.json");

	try {
		const raw = readFileSync(dataPath, "utf-8");
		const data = JSON.parse(raw) as Partial<VaultPaths>;
		return {
			ingredientsFilePath: data.ingredientsFilePath ?? defaults.ingredientsFilePath,
			ingredientServingsFilePath:
				data.ingredientServingsFilePath ?? defaults.ingredientServingsFilePath,
			mealsBasePath: data.mealsBasePath ?? defaults.mealsBasePath,
			targetsFilePath: data.targetsFilePath ?? defaults.targetsFilePath,
			weightsFilePath: data.weightsFilePath ?? defaults.weightsFilePath,
			inventoryLotsFilePath: data.inventoryLotsFilePath ?? defaults.inventoryLotsFilePath,
			shoppingListFilePath: data.shoppingListFilePath ?? defaults.shoppingListFilePath,
			restockLogFilePath: data.restockLogFilePath ?? defaults.restockLogFilePath,
			dayPlanPresetsFilePath: data.dayPlanPresetsFilePath ?? defaults.dayPlanPresetsFilePath,
			mealTemplatesPath: data.mealTemplatesPath ?? defaults.mealTemplatesPath,
		};
	} catch {
		return defaults;
	}
}

const PATHS = resolveVaultPaths();
const INGREDIENTS_PATH = PATHS.ingredientsFilePath;
const INGREDIENT_SERVINGS_PATH = PATHS.ingredientServingsFilePath;
const MEALS_BASE_PATH = PATHS.mealsBasePath;
const TARGETS_PATH = PATHS.targetsFilePath;
const WEIGHTS_PATH = PATHS.weightsFilePath;
const INVENTORY_LOTS_PATH = PATHS.inventoryLotsFilePath;
const SHOPPING_LIST_PATH = PATHS.shoppingListFilePath;
const RESTOCK_LOG_PATH = PATHS.restockLogFilePath;
const DAY_PLAN_PRESETS_PATH = PATHS.dayPlanPresetsFilePath;
const MEAL_TEMPLATES_PATH = PATHS.mealTemplatesPath;

function getFullPath(relativePath: string): string {
	return path.join(VAULT_PATH, relativePath);
}

async function readFile(relativePath: string): Promise<string | null> {
	try {
		return await fs.readFile(getFullPath(relativePath), "utf-8");
	} catch {
		return null;
	}
}

async function writeFile(relativePath: string, content: string): Promise<void> {
	const fullPath = getFullPath(relativePath);
	await fs.mkdir(path.dirname(fullPath), { recursive: true });
	await fs.writeFile(fullPath, content, "utf-8");
}

async function loadIngredients(): Promise<Ingredient[]> {
	const content = await readFile(INGREDIENTS_PATH);
	return content ? parseIngredientsCSV(content) : [];
}

async function loadIngredientServings(): Promise<IngredientServingRow[]> {
	const content = await readFile(INGREDIENT_SERVINGS_PATH);
	return content ? parseIngredientServingsCSV(content) : [];
}

function formatServingRowsForApi(
	rows: IngredientServingRow[],
	filter?: string
): Array<{
	ingredient: string;
	servingId: string;
	label: string;
	amount: number;
	baseUnit: string;
	isDefault: boolean;
}> {
	const needle = filter?.toLowerCase();
	const filtered = needle
		? rows.filter(r => r.ingredient.toLowerCase().includes(needle))
		: rows;

	return filtered.map(r => ({
		ingredient: r.ingredient,
		servingId: r.serving_id,
		label: r.label,
		amount: r.amount,
		baseUnit: r.base_unit,
		isDefault: r.is_default,
	}));
}

async function loadDailySpine(): Promise<DailySpineConfig> {
	const dataPath =
		PLUGIN_DATA_PATH ??
		path.join(VAULT_PATH, ".obsidian/plugins/diet-tracker/data.json");

	try {
		const raw = await fs.readFile(dataPath, "utf-8");
		const parsed = JSON.parse(raw) as { dailySpine?: DailySpineConfig };
		if (parsed.dailySpine?.items?.length) {
			return parsed.dailySpine;
		}
	} catch {
		// fall through
	}

	return DEFAULT_DAILY_SPINE;
}

async function loadTargetPhases(): Promise<TargetPhase[]> {
	const content = await readFile(TARGETS_PATH);
	return content ? parseTargetsCSV(content) : [];
}

async function loadWeights(): Promise<WeightEntry[]> {
	const content = await readFile(WEIGHTS_PATH);
	return content ? parseWeightCSV(content) : [];
}

async function loadInventoryLots(): Promise<InventoryLot[]> {
	const content = await readFile(INVENTORY_LOTS_PATH);
	return content ? parseInventoryLotsCSV(content) : [];
}

async function saveInventoryLots(lots: InventoryLot[]): Promise<void> {
	await writeFile(INVENTORY_LOTS_PATH, formatInventoryLotsCSV(lots));
}

async function loadShoppingList() {
	const content = await readFile(SHOPPING_LIST_PATH);
	return content ? parseShoppingListCSV(content) : [];
}

async function saveShoppingList(items: Awaited<ReturnType<typeof loadShoppingList>>): Promise<void> {
	await writeFile(SHOPPING_LIST_PATH, formatShoppingListCSV(items));
}

async function loadRestockLog() {
	const content = await readFile(RESTOCK_LOG_PATH);
	return content ? parseRestockLogCSV(content) : [];
}

async function saveRestockLog(entries: Awaited<ReturnType<typeof loadRestockLog>>): Promise<void> {
	await writeFile(RESTOCK_LOG_PATH, formatRestockLogCSV(entries));
}

async function loadDayPlanPresets() {
	const content = await readFile(DAY_PLAN_PRESETS_PATH);
	return content ? parseDayPlanPresets(content) : { presets: [] };
}

async function saveDayPlanPresets(data: Awaited<ReturnType<typeof loadDayPlanPresets>>): Promise<void> {
	await writeFile(DAY_PLAN_PRESETS_PATH, formatDayPlanPresets(data));
}

async function loadMealTemplates() {
	const content = await readFile(MEAL_TEMPLATES_PATH);
	return content ? parseMealTemplates(content) : { templates: [] };
}

async function loadPlansByDateRange(start: string, end: string): Promise<Map<string, DayPlan | null>> {
	const plans = new Map<string, DayPlan | null>();
	for (const date of listDatesInclusive(start, end)) {
		const content = await readFile(`${MEALS_BASE_PATH}/${date}.json`);
		plans.set(date, content ? parseDayPlan(content) : null);
	}
	return plans;
}

function resolveLogTime(slot: MealSlot | undefined, time?: string): string {
	if (time) return time;
	const planned = slot?.plannedTime?.replace(/^~/, "").trim();
	if (planned) return planned;
	return new Date().toTimeString().slice(0, 5);
}

function filterRemindDueLots(lots: InventoryLot[], today = getDateString()): InventoryLot[] {
	return lots.filter(l => l.remind_on && l.remind_on <= today && (l.quantity ?? 0) > 0);
}

function emptyLotFields(): Pick<
	InventoryLot,
	"state" | "expiry_date" | "opened_date" | "days_after_open" | "pack_size" | "skip_use_first"
> {
	return {
		state: "closed",
		expiry_date: "",
		opened_date: "",
		days_after_open: null,
		pack_size: null,
		skip_use_first: false,
	};
}

function findSlotByName(plan: DayPlan, slotName: string): MealSlot | undefined {
	return plan.slots.find(s => s.name.toLowerCase() === slotName.toLowerCase());
}

function findSlotById(plan: DayPlan, slotId: string): MealSlot | undefined {
	return plan.slots.find(s => s.id === slotId);
}

function findEntryInSlot(slot: MealSlot, entryNameOrId: string): SlotEntry | undefined {
	return slot.entries.find(
		e => e.id === entryNameOrId || e.name.toLowerCase() === entryNameOrId.toLowerCase()
	);
}

async function loadDayPlan(date: string): Promise<{ plan: DayPlan; planPath: string } | null> {
	const planPath = `${MEALS_BASE_PATH}/${date}.json`;
	const content = await readFile(planPath);
	if (!content) return null;
	const plan = parseDayPlan(content);
	if (!plan) return null;
	return { plan, planPath };
}

async function saveDayPlan(planPath: string, plan: DayPlan): Promise<void> {
	await writeFile(planPath, formatDayPlan(plan));
}

function getDateString(date: Date = new Date()): string {
	return date.toISOString().split("T")[0];
}

// Create MCP Server
const server = new Server(
	{ name: "diet-tracker", version: "1.0.0" },
	{ capabilities: { tools: {}, resources: {} } }
);

// List available tools
server.setRequestHandler(ListToolsRequestSchema, async () => ({
	tools: [
		{
			name: "get_day_plan",
			description: "Get meal plan for a specific date with calculated macros. Returns logged and planned meals with totals.",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format. Defaults to today." }
				}
			}
		},
		{
			name: "add_meal_slot",
			description: "Add a new meal time (e.g., Breakfast, Lunch) to a day's plan",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format" },
					name: { type: "string", description: "Meal time name (e.g., 'Breakfast', 'Lunch')" },
					plannedTime: { type: "string", description: "Planned time (e.g., '08:30')" }
				},
				required: ["name"]
			}
		},
		{
			name: "add_meal_to_slot",
			description: "Add a meal with ingredients to a meal time. Calculates macros automatically from ingredients database.",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format" },
					slotName: { type: "string", description: "Name of the meal time to add meal to" },
					mealName: { type: "string", description: "Name for the meal" },
					parts: {
						type: "array",
						description: "List of ingredients",
						items: {
							type: "object",
							properties: {
								ingredient: { type: "string", description: "Ingredient name (must match ingredients database)" },
								quantity: { type: "number", description: "Amount" },
								unit: { type: "string", description: "Unit (e.g., 'g', 'ml', or empty for count)" }
							},
							required: ["ingredient", "quantity"]
						}
					}
				},
				required: ["slotName", "mealName", "parts"]
			}
		},
		{
			name: "log_meal_slot",
			description: "Log all remaining entries in a planned meal time (alias for logging everything at once). Uses 30-minute merge rule.",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format" },
					slotName: { type: "string", description: "Name of the meal time to log" },
					slotId: { type: "string", description: "Meal time ID (alternative to slotName)" },
					time: { type: "string", description: "Time eaten (e.g., '12:30'). Defaults to meal time plannedTime, then current time." },
					updateInventory: { type: "boolean", description: "Deduct from inventory lots (default true)" }
				}
			}
		},
		{
			name: "add_ingredient_to_slot",
			description: "Add a single-ingredient entry to a planned meal time",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string" },
					slotName: { type: "string" },
					slotId: { type: "string" },
					ingredient: { type: "string" },
					quantity: { type: "number" },
					unit: { type: "string" },
					name: { type: "string", description: "Display name (defaults to ingredient label)" }
				},
				required: ["ingredient", "quantity"]
			}
		},
		{
			name: "log_entry",
			description: "Log partial or full quantity from a planned entry. Merges into a logged meal time within 30 minutes of loggedAt.",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string" },
					slotId: { type: "string" },
					slotName: { type: "string" },
					entryId: { type: "string" },
					entryName: { type: "string" },
					partIndex: { type: "number", description: "For meal entries, log a specific part" },
					quantity: { type: "number", description: "Amount to log (defaults to remaining)" },
					time: { type: "string", description: "Time eaten. Defaults to meal time plannedTime, then current time." },
					updateInventory: { type: "boolean" }
				}
			}
		},
		{
			name: "move_entry",
			description: "Move a planned entry to another planned meal time or a new meal time",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string" },
					fromSlotId: { type: "string" },
					fromSlotName: { type: "string" },
					entryId: { type: "string" },
					entryName: { type: "string" },
					toSlotId: { type: "string" },
					toSlotName: { type: "string" },
					newSlotName: { type: "string", description: "Create new meal time with this name" }
				}
			}
		},
		{
			name: "update_slot",
			description: "Rename a meal time or change its planned/logged time",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string" },
					slotId: { type: "string" },
					slotName: { type: "string", description: "Find meal time by name" },
					newName: { type: "string" },
					plannedTime: { type: "string" },
					loggedAt: { type: "string" }
				}
			}
		},
		{
			name: "update_meal",
			description: "Update an existing meal by replacing its ingredients entirely",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format" },
					slotName: { type: "string", description: "Name of the meal time containing the meal" },
					mealName: { type: "string", description: "Name of the meal to update" },
					newParts: {
						type: "array",
						description: "New list of ingredients (replaces existing)",
						items: {
							type: "object",
							properties: {
								ingredient: { type: "string" },
								quantity: { type: "number" },
								unit: { type: "string" }
							},
							required: ["ingredient", "quantity"]
						}
					}
				},
				required: ["slotName", "mealName", "newParts"]
			}
		},
		{
			name: "update_meal_part",
			description: "Update a specific ingredient in a meal (change quantity or unit)",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format" },
					slotName: { type: "string", description: "Name of the meal time" },
					mealName: { type: "string", description: "Name of the meal" },
					ingredient: { type: "string", description: "Ingredient name to update" },
					quantity: { type: "number", description: "New quantity" },
					unit: { type: "string", description: "New unit (optional)" }
				},
				required: ["slotName", "mealName", "ingredient", "quantity"]
			}
		},
		{
			name: "remove_meal_part",
			description: "Remove a specific ingredient from a meal",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format" },
					slotName: { type: "string", description: "Name of the meal time" },
					mealName: { type: "string", description: "Name of the meal" },
					ingredient: { type: "string", description: "Ingredient name to remove" }
				},
				required: ["slotName", "mealName", "ingredient"]
			}
		},
		{
			name: "delete_meal",
			description: "Delete a meal from a meal time",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format" },
					slotName: { type: "string", description: "Name of the meal time" },
					mealName: { type: "string", description: "Name of the meal to delete" }
				},
				required: ["slotName", "mealName"]
			}
		},
		{
			name: "delete_slot",
			description: "Delete an entire meal time from a day",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format" },
					slotName: { type: "string", description: "Name of the meal time to delete" }
				},
				required: ["slotName"]
			}
		},
		{
			name: "get_ingredients",
			description: "List all ingredients from the database with their nutritional information",
			inputSchema: {
				type: "object",
				properties: {
					search: { type: "string", description: "Optional search term to filter ingredients" }
				}
			}
		},
		{
			name: "get_ingredient_servings",
			description: "List log units (servings) for ingredients — e.g. slice, can, scoop, 100g. Each maps quantity to grams or milliliters for macro calculation. Use when interpreting or building part.unit on meals.",
			inputSchema: {
				type: "object",
				properties: {
					ingredient: { type: "string", description: "Optional filter by ingredient id or substring" }
				}
			}
		},
		{
			name: "add_ingredient",
			description: "Add a new ingredient to the database with its nutritional information per unit",
			inputSchema: {
				type: "object",
				properties: {
					name: { type: "string", description: "Ingredient name" },
					unit: { type: "string", description: "Base unit (e.g., '100g', '1 large egg', '1 can')" },
					kcal: { type: "number", description: "Calories per unit" },
					protein: { type: "number", description: "Protein in grams per unit" },
					fat: { type: "number", description: "Fat in grams per unit" },
					carbs: { type: "number", description: "Carbohydrates in grams per unit" },
					fiber: { type: "number", description: "Fiber in grams per unit" },
					notes: { type: "string", description: "Optional notes about the ingredient" }
				},
				required: ["name", "unit"]
			}
		},
		{
			name: "update_ingredient",
			description: "Update an existing ingredient in the database",
			inputSchema: {
				type: "object",
				properties: {
					name: { type: "string", description: "Ingredient name to update (exact match)" },
					unit: { type: "string", description: "New base unit" },
					kcal: { type: "number", description: "New calories per unit" },
					protein: { type: "number", description: "New protein in grams per unit" },
					fat: { type: "number", description: "New fat in grams per unit" },
					carbs: { type: "number", description: "New carbohydrates in grams per unit" },
					fiber: { type: "number", description: "New fiber in grams per unit" },
					notes: { type: "string", description: "New notes" }
				},
				required: ["name"]
			}
		},
		{
			name: "delete_ingredient",
			description: "Delete an ingredient from the database",
			inputSchema: {
				type: "object",
				properties: {
					name: { type: "string", description: "Ingredient name to delete (exact match)" }
				},
				required: ["name"]
			}
		},
		{
			name: "calculate_macros",
			description: "Calculate macros for a list of ingredients/quantities",
			inputSchema: {
				type: "object",
				properties: {
					parts: {
						type: "array",
						items: {
							type: "object",
							properties: {
								ingredient: { type: "string" },
								quantity: { type: "number" },
								unit: { type: "string" }
							},
							required: ["ingredient", "quantity"]
						}
					}
				},
				required: ["parts"]
			}
		},
		{
			name: "get_targets",
			description: "Get macro targets for a specific date. Returns active phase and targets for rest/training days.",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format. Defaults to today." }
				}
			}
		},
		{
			name: "get_coach_context",
			description: "Bootstrap snapshot for diet coaching: active targets, weight trends, diet history with logged meals, today's full plan, daily spine config, and training-day status. Call once at session start instead of separate get_targets + get_day_plan + get_weight_history calls.",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Anchor date in YYYY-MM-DD format. Defaults to today." },
					history_days: { type: "number", description: "Days of diet/weight history to include (1-14). Defaults to 7." }
				}
			}
		},
		{
			name: "set_targets",
			description: "Create a new target phase with macro targets for rest and training days",
			inputSchema: {
				type: "object",
				properties: {
					phaseName: { type: "string", description: "Name of the phase (e.g., 'Cut', 'Bulk')" },
					startDate: { type: "string", description: "Start date in YYYY-MM-DD format. Defaults to today." },
					restDay: {
						type: "object",
						description: "Rest day targets",
						properties: {
							kcal: { type: "number" },
							protein: { type: "object", properties: { min: { type: "number" }, max: { type: "number" } } },
							fat: { type: "object", properties: { min: { type: "number" }, max: { type: "number" } } },
							carbs: { type: "object", properties: { min: { type: "number" }, max: { type: "number" } } },
							fiber: { type: "object", properties: { min: { type: "number" }, max: { type: "number" } } }
						}
					},
					trainingDay: {
						type: "object",
						description: "Training day targets",
						properties: {
							kcal: { type: "number" },
							protein: { type: "object", properties: { min: { type: "number" }, max: { type: "number" } } },
							fat: { type: "object", properties: { min: { type: "number" }, max: { type: "number" } } },
							carbs: { type: "object", properties: { min: { type: "number" }, max: { type: "number" } } },
							fiber: { type: "object", properties: { min: { type: "number" }, max: { type: "number" } } }
						}
					}
				},
				required: ["phaseName", "restDay", "trainingDay"]
			}
		},
		{
			name: "end_target_phase",
			description: "End the current active target phase",
			inputSchema: {
				type: "object",
				properties: {
					endDate: { type: "string", description: "End date in YYYY-MM-DD format. Defaults to today." }
				}
			}
		},
		{
			name: "log_weight",
			description: "Log a weight measurement",
			inputSchema: {
				type: "object",
				properties: {
					weight_kg: { type: "number", description: "Weight in kilograms" },
					date: { type: "string", description: "Date in YYYY-MM-DD format. Defaults to today." },
					time: { type: "string", description: "Time of measurement. Defaults to 'protocol'." },
					notes: { type: "string", description: "Optional notes" }
				},
				required: ["weight_kg"]
			}
		},
		{
			name: "get_weight_history",
			description: "Get weight history with optional rolling average",
			inputSchema: {
				type: "object",
				properties: {
					days: { type: "number", description: "Number of days of history. Defaults to 30." }
				}
			}
		},
		{
			name: "set_day_type",
			description: "Set whether a day is a rest day or training day",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format. Defaults to today." },
					dayType: { type: "string", enum: ["rest", "training"], description: "Day type" }
				},
				required: ["dayType"]
			}
		},
		{
			name: "get_inventory_lots",
			description: "Get inventory lots from inventory-lots.csv. Call without filters for the full on-hand list. remind_due returns lots with remind_on date on or before today.",
			inputSchema: {
				type: "object",
				properties: {
					ingredient_id: { type: "string", description: "Filter by ingredient ID" },
					remind_due: { type: "boolean", description: "Only lots with remind_on on or before today" },
					in_stock_only: { type: "boolean", description: "Exclude lots with quantity 0 (default true when omitted)" }
				}
			}
		},
		{
			name: "get_inventory_overview",
			description: "Inventory dashboard: in-stock lots plus common missing items (used or planned in recent days).",
			inputSchema: {
				type: "object",
				properties: {
					sort: { type: "string", enum: ["frequency", "macro", "upcoming"], description: "Sort mode (default frequency)" },
					days: { type: "number", description: "Lookback/lookahead window in days (default 7)" }
				}
			}
		},
		{
			name: "add_inventory_lot",
			description: "Add a new inventory lot linked to an ingredient",
			inputSchema: {
				type: "object",
				properties: {
					ingredient_id: { type: "string", description: "Ingredient ID from ingredients database" },
					quantity: { type: "number" },
					unit: { type: "string" },
					label: { type: "string", description: "Human-readable label (defaults from ingredient id)" },
					notes: { type: "string" },
					remind_on: { type: "string", description: "YYYY-MM-DD reminder for fractional/open lots" }
				},
				required: ["ingredient_id", "quantity", "unit"]
			}
		},
		{
			name: "update_inventory_lot",
			description: "Update an existing inventory lot by ID",
			inputSchema: {
				type: "object",
				properties: {
					id: { type: "string", description: "Lot ID" },
					ingredient_id: { type: "string" },
					quantity: { type: "number" },
					unit: { type: "string" },
					label: { type: "string" },
					notes: { type: "string" },
					remind_on: { type: "string", description: "YYYY-MM-DD" }
				},
				required: ["id"]
			}
		},
		{
			name: "delete_inventory_lot",
			description: "Delete an inventory lot by ID",
			inputSchema: {
				type: "object",
				properties: {
					id: { type: "string", description: "Lot ID" }
				},
				required: ["id"]
			}
		},
		{
			name: "preview_log_inventory",
			description: "Preview inventory deductions for logging a meal time entry or whole slot (no writes).",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format" },
					slotId: { type: "string" },
					slotName: { type: "string" },
					entryId: { type: "string", description: "Omit to preview all remaining entries in the slot" },
					entryName: { type: "string" },
					partIndex: { type: "number" },
					quantity: { type: "number", description: "Amount to log (defaults to remaining)" }
				}
			}
		},
		{
			name: "get_shopping_list",
			description: "Get current shopping list items",
			inputSchema: { type: "object", properties: {} }
		},
		{
			name: "add_to_shopping_list",
			description: "Add or merge quantity for an ingredient on the shopping list",
			inputSchema: {
				type: "object",
				properties: {
					ingredient_id: { type: "string" },
					quantity: { type: "number" },
					unit: { type: "string" },
					notes: { type: "string" }
				},
				required: ["ingredient_id", "quantity", "unit"]
			}
		},
		{
			name: "remove_shopping_list_item",
			description: "Remove an item from the shopping list by id",
			inputSchema: {
				type: "object",
				properties: {
					id: { type: "string" }
				},
				required: ["id"]
			}
		},
		{
			name: "restock_from_shopping",
			description: "Move a shopping list item into inventory (merges same ingredient+unit lots)",
			inputSchema: {
				type: "object",
				properties: {
					id: { type: "string", description: "Shopping list item id" },
					label: { type: "string", description: "Optional lot label override" }
				},
				required: ["id"]
			}
		},
		{
			name: "generate_shopping_list_from_plans",
			description: "Build shopping list items from planned meals in a date range and merge into the list",
			inputSchema: {
				type: "object",
				properties: {
					start: { type: "string", description: "Start date YYYY-MM-DD" },
					end: { type: "string", description: "End date YYYY-MM-DD" }
				},
				required: ["start", "end"]
			}
		},
		{
			name: "get_day_plan_presets",
			description: "List day plan presets (rest day, training day templates, etc.)",
			inputSchema: { type: "object", properties: {} }
		},
		{
			name: "apply_day_plan_preset",
			description: "Apply a day plan preset to a date (inserts planned meal times)",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date YYYY-MM-DD" },
					presetId: { type: "string" },
					replaceExisting: { type: "boolean", description: "Remove existing planned slots first (keeps logged)" }
				},
				required: ["date", "presetId"]
			}
		},
		{
			name: "get_period_report",
			description: "Period report: daily eaten macros, weight trend, ingredient usage, macro contributors",
			inputSchema: {
				type: "object",
				properties: {
					start: { type: "string", description: "Start date YYYY-MM-DD" },
					end: { type: "string", description: "End date YYYY-MM-DD" }
				},
				required: ["start", "end"]
			}
		},
		{
			name: "link_lot_to_ingredient",
			description: "Link an inventory lot to an ingredient ID",
			inputSchema: {
				type: "object",
				properties: {
					id: { type: "string", description: "Lot ID" },
					ingredient_id: { type: "string", description: "Ingredient ID to link" }
				},
				required: ["id", "ingredient_id"]
			}
		}
	]
}));

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
	const { name, arguments: args } = request.params;

	try {
		switch (name) {
			case "get_day_plan": {
				const date = (args?.date as string) || getDateString();
				const planPath = `${MEALS_BASE_PATH}/${date}.json`;
				const content = await readFile(planPath);
				const plan = content ? parseDayPlan(content) : null;
				if (!plan) {
					return { content: [{ type: "text", text: JSON.stringify({ date, message: "No meal plan for this date", slots: [] }) }] };
				}

				const [ingredients, servingRows, phases] = await Promise.all([
					loadIngredients(),
					loadIngredientServings(),
					loadTargetPhases(),
				]);

				const result = buildDayPlanDetail(plan, ingredients, phases, servingRows);
				return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
			}

			case "get_coach_context": {
				const anchorDate = (args?.date as string) || getDateString();
				const historyDays = (args?.history_days as number) || 7;
				const result = await buildCoachContext({
					anchorDate,
					historyDays,
					mealsBasePath: MEALS_BASE_PATH,
					readFile,
					loadIngredients,
					loadIngredientServings,
					loadTargetPhases,
					loadWeights,
					loadDailySpine,
				});
				return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
			}

			case "add_meal_slot": {
				const date = (args?.date as string) || getDateString();
				const slotName = args?.name as string;
				const plannedTime = args?.plannedTime as string || "";

				const planPath = `${MEALS_BASE_PATH}/${date}.json`;
				const content = await readFile(planPath);
				let plan = content ? parseDayPlan(content) : null;

				if (!plan) {
					plan = { date, dayType: "rest", slots: [] };
				}

				const newSlot = createMealSlot(slotName, plannedTime);

				plan.slots.push(newSlot);
				await writeFile(planPath, formatDayPlan(plan));

				return { content: [{ type: "text", text: `Added meal time "${slotName}" to ${date} (id: ${newSlot.id})` }] };
			}

			case "add_meal_to_slot": {
				const date = (args?.date as string) || getDateString();
				const slotName = args?.slotName as string;
				const mealName = args?.mealName as string;
				const parts = (args?.parts as MealPart[]) || [];

				const planPath = `${MEALS_BASE_PATH}/${date}.json`;
				const content = await readFile(planPath);
				let plan = content ? parseDayPlan(content) : null;

				if (!plan) {
					plan = { date, dayType: "rest", slots: [] };
				}

				let slot = slotName ? findSlotByName(plan, slotName) : undefined;
				if (!slot) {
					slot = createMealSlot(slotName || "New meal time");
					plan.slots.push(slot);
				}

				const ingredients = await loadIngredients();
				const servingRows = await loadIngredientServings();
				const entry = createSlotEntry(
					"meal",
					mealName,
					parts.map(p => ({ ingredient: p.ingredient, quantity: p.quantity, unit: p.unit || "", plannedTotal: p.quantity }))
				);

				slot.entries.push(entry);
				await writeFile(planPath, formatDayPlan(plan));

				const entryMacros = calculateEntryMacros(entry, ingredients, servingRows);
				return { 
					content: [{ 
						type: "text", 
						text: `Added meal entry "${mealName}" to ${slot.name} (entry id: ${entry.id}).\nMacros: ${formatMacros(entryMacros)}` 
					}] 
				};
			}

			case "add_ingredient_to_slot": {
				const date = (args?.date as string) || getDateString();
				const slotName = args?.slotName as string;
				const slotId = args?.slotId as string;
				const ingredient = args?.ingredient as string;
				const quantity = args?.quantity as number;
				const unit = (args?.unit as string) || "";
				const displayName = args?.name as string | undefined;

				const planPath = `${MEALS_BASE_PATH}/${date}.json`;
				const content = await readFile(planPath);
				let plan = content ? parseDayPlan(content) : null;
				if (!plan) plan = { date, dayType: "rest", slots: [] };

				let slot = slotId ? findSlotById(plan, slotId) : slotName ? findSlotByName(plan, slotName) : undefined;
				if (!slot) {
					slot = createMealSlot(slotName || "New meal time");
					plan.slots.push(slot);
				}

				const entry = entryFromIngredient(ingredient, quantity, unit, displayName);
				slot.entries.push(entry);
				await writeFile(planPath, formatDayPlan(plan));

				return { content: [{ type: "text", text: `Added ingredient entry "${entry.name}" to ${slot.name} (id: ${entry.id})` }] };
			}

			case "log_entry": {
				const date = (args?.date as string) || getDateString();
				const updateInventory = args?.updateInventory !== false;
				const loaded = await loadDayPlan(date);
				if (!loaded) return { content: [{ type: "text", text: `No meal plan found for ${date}` }] };

				const { plan, planPath } = loaded;
				const slotId = args?.slotId as string;
				const slotName = args?.slotName as string;
				const slot = slotId ? findSlotById(plan, slotId) : slotName ? findSlotByName(plan, slotName) : undefined;
				const time = resolveLogTime(slot, args?.time as string | undefined);
				if (!slot || slot.status !== "planned") {
					return { content: [{ type: "text", text: "Planned meal time not found" }] };
				}

				const entryId = args?.entryId as string;
				const entryName = args?.entryName as string;
				const entry = entryId ? slot.entries.find(e => e.id === entryId) : entryName ? findEntryInSlot(slot, entryName) : undefined;
				if (!entry) return { content: [{ type: "text", text: "Entry not found" }] };

				const ingredients = await loadIngredients();
				let lots = await loadInventoryLots();
				const result = applyLogEntry({
					plan,
					planSlotId: slot.id,
					entryId: entry.id,
					partIndex: args?.partIndex as number | undefined,
					logQuantity: args?.quantity as number | undefined,
					loggedAt: time,
					updateInventory,
					ingredients,
					inventoryLots: lots
				});

				await saveDayPlan(planPath, result.plan);
				if (updateInventory) await saveInventoryLots(result.inventoryLots);

				return {
					content: [{
						type: "text",
						text: `Logged ${entry.name} at ${time}.${result.warnings.length ? "\nWarnings: " + result.warnings.join("; ") : ""}`
					}]
				};
			}

			case "move_entry": {
				const date = (args?.date as string) || getDateString();
				const loaded = await loadDayPlan(date);
				if (!loaded) return { content: [{ type: "text", text: `No meal plan found for ${date}` }] };

				const { plan, planPath } = loaded;
				const fromSlotId = args?.fromSlotId as string;
				const fromSlotName = args?.fromSlotName as string;
				const fromSlot = fromSlotId ? findSlotById(plan, fromSlotId) : fromSlotName ? findSlotByName(plan, fromSlotName) : undefined;
				if (!fromSlot) return { content: [{ type: "text", text: "Source meal time not found" }] };

				const entryId = args?.entryId as string;
				const entryName = args?.entryName as string;
				const entry = entryId ? fromSlot.entries.find(e => e.id === entryId) : entryName ? findEntryInSlot(fromSlot, entryName) : undefined;
				if (!entry) return { content: [{ type: "text", text: "Entry not found" }] };

				const toSlotId = args?.toSlotId as string;
				const toSlotName = args?.toSlotName as string;
				const newSlotName = args?.newSlotName as string;
				let target: string | "new";
				if (newSlotName) target = "new";
				else if (toSlotId) target = toSlotId;
				else if (toSlotName) {
					const toSlot = findSlotByName(plan, toSlotName);
					if (!toSlot) return { content: [{ type: "text", text: `Target meal time "${toSlotName}" not found` }] };
					target = toSlot.id;
				} else {
					return { content: [{ type: "text", text: "Specify toSlotId, toSlotName, or newSlotName" }] };
				}

				const updated = moveEntry(plan, fromSlot.id, entry.id, target, newSlotName);
				await saveDayPlan(planPath, updated);
				return { content: [{ type: "text", text: `Moved "${entry.name}"` }] };
			}

			case "update_slot": {
				const date = (args?.date as string) || getDateString();
				const loaded = await loadDayPlan(date);
				if (!loaded) return { content: [{ type: "text", text: `No meal plan found for ${date}` }] };

				const { plan, planPath } = loaded;
				const slotId = args?.slotId as string;
				const slotName = args?.slotName as string;
				const slot = slotId ? findSlotById(plan, slotId) : slotName ? findSlotByName(plan, slotName) : undefined;
				if (!slot) return { content: [{ type: "text", text: "Meal time not found" }] };

				if (args?.newName) slot.name = args.newName as string;
				if (args?.plannedTime !== undefined) slot.plannedTime = args.plannedTime as string;
				if (args?.loggedAt !== undefined) slot.loggedAt = args.loggedAt as string;

				await saveDayPlan(planPath, plan);
				return { content: [{ type: "text", text: `Updated meal time "${slot.name}"` }] };
			}

			case "log_meal_slot": {
				const date = (args?.date as string) || getDateString();
				const slotName = args?.slotName as string;
				const slotId = args?.slotId as string;
				const updateInventory = args?.updateInventory !== false;

				const loaded = await loadDayPlan(date);
				if (!loaded) return { content: [{ type: "text", text: `No meal plan found for ${date}` }] };

				const { plan, planPath } = loaded;
				const slot = slotId ? findSlotById(plan, slotId) : slotName ? findSlotByName(plan, slotName) : undefined;
				const time = resolveLogTime(slot, args?.time as string | undefined);
				if (!slot || slot.status !== "planned") {
					return { content: [{ type: "text", text: "Planned meal time not found" }] };
				}

				const ingredients = await loadIngredients();
				let lots = await loadInventoryLots();
				const result = applyLogAllRemainingInSlot(plan, slot.id, time, updateInventory, ingredients, lots);
				await saveDayPlan(planPath, result.plan);
				if (updateInventory) await saveInventoryLots(result.inventoryLots);

				return {
					content: [{
						type: "text",
						text: `Logged all remaining in "${slot.name}" at ${time}.${result.warnings.length ? "\nWarnings: " + result.warnings.join("; ") : ""}`
					}]
				};
			}

			case "update_meal": {
				const date = (args?.date as string) || getDateString();
				const slotName = args?.slotName as string;
				const mealName = args?.mealName as string;
				const newParts = (args?.newParts as MealPart[]) || [];

				const loaded = await loadDayPlan(date);
				if (!loaded) return { content: [{ type: "text", text: `No meal plan found for ${date}` }] };

				const { plan, planPath } = loaded;
				const slot = findSlotByName(plan, slotName);
				if (!slot) return { content: [{ type: "text", text: `Meal time "${slotName}" not found` }] };

				const entry = findEntryInSlot(slot, mealName);
				if (!entry) return { content: [{ type: "text", text: `Entry "${mealName}" not found in meal time "${slotName}"` }] };

				entry.parts = newParts.map(p => ({
					ingredient: p.ingredient,
					quantity: p.quantity,
					unit: p.unit || "",
					plannedTotal: p.plannedTotal ?? p.quantity
				}));
				await saveDayPlan(planPath, plan);

				const ingredients = await loadIngredients();
				const servingRows = await loadIngredientServings();
				const entryMacros = calculateEntryMacros(entry, ingredients, servingRows);
				return { 
					content: [{ 
						type: "text", 
						text: `Updated entry "${mealName}".\nNew macros: ${formatMacros(entryMacros)}` 
					}] 
				};
			}

			case "update_meal_part": {
				const date = (args?.date as string) || getDateString();
				const slotName = args?.slotName as string;
				const mealName = args?.mealName as string;
				const ingredientName = args?.ingredient as string;
				const quantity = args?.quantity as number;
				const unit = args?.unit as string | undefined;

				const loaded = await loadDayPlan(date);
				if (!loaded) return { content: [{ type: "text", text: `No meal plan found for ${date}` }] };

				const { plan, planPath } = loaded;
				const slot = findSlotByName(plan, slotName);
				if (!slot) return { content: [{ type: "text", text: `Meal time "${slotName}" not found` }] };

				const entry = findEntryInSlot(slot, mealName);
				if (!entry) return { content: [{ type: "text", text: `Entry "${mealName}" not found` }] };

				const part = entry.parts.find(p => p.ingredient.toLowerCase() === ingredientName.toLowerCase());
				if (!part) return { content: [{ type: "text", text: `Ingredient "${ingredientName}" not found in entry "${mealName}"` }] };

				part.quantity = quantity;
				if (unit !== undefined) part.unit = unit;
				await saveDayPlan(planPath, plan);

				const ingredients = await loadIngredients();
				const servingRows = await loadIngredientServings();
				const partMacros = calculatePartMacros(part, ingredients, servingRows);
				return { 
					content: [{ 
						type: "text", 
						text: `Updated ${part.ingredient} to ${quantity}${part.unit}${partMacros ? `. Macros: ${formatMacros(partMacros)}` : ''}` 
					}] 
				};
			}

			case "remove_meal_part": {
				const date = (args?.date as string) || getDateString();
				const slotName = args?.slotName as string;
				const mealName = args?.mealName as string;
				const ingredientName = args?.ingredient as string;

				const loaded = await loadDayPlan(date);
				if (!loaded) return { content: [{ type: "text", text: `No meal plan found for ${date}` }] };

				const { plan, planPath } = loaded;
				const slot = findSlotByName(plan, slotName);
				if (!slot) return { content: [{ type: "text", text: `Meal time "${slotName}" not found` }] };

				const entry = findEntryInSlot(slot, mealName);
				if (!entry) return { content: [{ type: "text", text: `Entry "${mealName}" not found` }] };

				const partIndex = entry.parts.findIndex(p => p.ingredient.toLowerCase() === ingredientName.toLowerCase());
				if (partIndex === -1) return { content: [{ type: "text", text: `Ingredient "${ingredientName}" not found` }] };

				const removed = entry.parts.splice(partIndex, 1)[0];
				await saveDayPlan(planPath, plan);

				return { content: [{ type: "text", text: `Removed ${removed.ingredient} from entry "${mealName}"` }] };
			}

			case "delete_meal": {
				const date = (args?.date as string) || getDateString();
				const slotName = args?.slotName as string;
				const mealName = args?.mealName as string;

				const loaded = await loadDayPlan(date);
				if (!loaded) return { content: [{ type: "text", text: `No meal plan found for ${date}` }] };

				const { plan, planPath } = loaded;
				const slot = findSlotByName(plan, slotName);
				if (!slot) return { content: [{ type: "text", text: `Meal time "${slotName}" not found` }] };

				const entryIndex = slot.entries.findIndex(e => e.name.toLowerCase() === mealName.toLowerCase());
				if (entryIndex === -1) return { content: [{ type: "text", text: `Entry "${mealName}" not found` }] };

				slot.entries.splice(entryIndex, 1);
				await saveDayPlan(planPath, plan);

				return { content: [{ type: "text", text: `Deleted entry "${mealName}" from meal time "${slotName}"` }] };
			}

			case "delete_slot": {
				const date = (args?.date as string) || getDateString();
				const slotName = args?.slotName as string;

				const planPath = `${MEALS_BASE_PATH}/${date}.json`;
				const content = await readFile(planPath);
				const plan = content ? parseDayPlan(content) : null;

				if (!plan) {
					return { content: [{ type: "text", text: `No meal plan found for ${date}` }] };
				}

				const slotIndex = plan.slots.findIndex(s => s.name.toLowerCase() === slotName.toLowerCase());
				if (slotIndex === -1) {
					return { content: [{ type: "text", text: `Meal time "${slotName}" not found` }] };
				}

				plan.slots.splice(slotIndex, 1);
				await writeFile(planPath, formatDayPlan(plan));

				return { content: [{ type: "text", text: `Deleted meal time "${slotName}" from ${date}` }] };
			}

			case "get_ingredients": {
				const search = (args?.search as string)?.toLowerCase() || "";
				const ingredients = await loadIngredients();
				
				const filtered = search 
					? ingredients.filter(i => i.ingredient.toLowerCase().includes(search))
					: ingredients;

				const result = filtered.map(i => ({
					name: i.ingredient,
					unit: i.unit,
					per_unit: {
						kcal: i.kcal,
						protein: i.protein_g,
						fat: i.fat_g,
						carbs: i.carbs_g,
						fiber: i.fiber_g
					}
				}));

				return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
			}

			case "get_ingredient_servings": {
				const ingredient = args?.ingredient as string | undefined;
				const servingRows = await loadIngredientServings();
				const result = formatServingRowsForApi(servingRows, ingredient);
				return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
			}

			case "add_ingredient": {
				const ingredientName = args?.name as string;
				const unit = args?.unit as string;
				const kcal = args?.kcal as number | undefined;
				const protein = args?.protein as number | undefined;
				const fat = args?.fat as number | undefined;
				const carbs = args?.carbs as number | undefined;
				const fiber = args?.fiber as number | undefined;
				const notes = (args?.notes as string) || "";

				const ingredients = await loadIngredients();
				
				// Check if ingredient already exists
				const existing = ingredients.find(i => i.ingredient.toLowerCase() === ingredientName.toLowerCase());
				if (existing) {
					return { content: [{ type: "text", text: `Ingredient "${ingredientName}" already exists. Use update_ingredient to modify it.` }] };
				}

				const newIngredient: Ingredient = {
					ingredient: ingredientName,
					unit,
					kcal: kcal ?? null,
					protein_g: protein ?? null,
					fat_g: fat ?? null,
					carbs_g: carbs ?? null,
					fiber_g: fiber ?? null,
					notes,
					skip_use_first: false
				};

				ingredients.push(newIngredient);
				ingredients.sort((a, b) => a.ingredient.localeCompare(b.ingredient));
				await writeFile(INGREDIENTS_PATH, formatIngredientsCSV(ingredients));

				return { 
					content: [{ 
						type: "text", 
						text: `Added ingredient "${ingredientName}" (${unit}): ${kcal ?? 0} kcal, ${protein ?? 0}g P, ${fat ?? 0}g F, ${carbs ?? 0}g C, ${fiber ?? 0}g fiber` 
					}] 
				};
			}

			case "update_ingredient": {
				const ingredientName = args?.name as string;
				const ingredients = await loadIngredients();
				
				const index = ingredients.findIndex(i => i.ingredient.toLowerCase() === ingredientName.toLowerCase());
				if (index === -1) {
					return { content: [{ type: "text", text: `Ingredient "${ingredientName}" not found` }] };
				}

				const existing = ingredients[index];
				
				// Update only provided fields
				if (args?.unit !== undefined) existing.unit = args.unit as string;
				if (args?.kcal !== undefined) existing.kcal = args.kcal as number;
				if (args?.protein !== undefined) existing.protein_g = args.protein as number;
				if (args?.fat !== undefined) existing.fat_g = args.fat as number;
				if (args?.carbs !== undefined) existing.carbs_g = args.carbs as number;
				if (args?.fiber !== undefined) existing.fiber_g = args.fiber as number;
				if (args?.notes !== undefined) existing.notes = args.notes as string;

				await writeFile(INGREDIENTS_PATH, formatIngredientsCSV(ingredients));

				return { 
					content: [{ 
						type: "text", 
						text: `Updated ingredient "${existing.ingredient}" (${existing.unit}): ${existing.kcal ?? 0} kcal, ${existing.protein_g ?? 0}g P, ${existing.fat_g ?? 0}g F, ${existing.carbs_g ?? 0}g C, ${existing.fiber_g ?? 0}g fiber` 
					}] 
				};
			}

			case "delete_ingredient": {
				const ingredientName = args?.name as string;
				const ingredients = await loadIngredients();
				
				const index = ingredients.findIndex(i => i.ingredient.toLowerCase() === ingredientName.toLowerCase());
				if (index === -1) {
					return { content: [{ type: "text", text: `Ingredient "${ingredientName}" not found` }] };
				}

				const deleted = ingredients.splice(index, 1)[0];
				await writeFile(INGREDIENTS_PATH, formatIngredientsCSV(ingredients));

				return { content: [{ type: "text", text: `Deleted ingredient "${deleted.ingredient}"` }] };
			}

			case "calculate_macros": {
				const parts = (args?.parts as MealPart[]) || [];
				const [ingredients, servingRows] = await Promise.all([
					loadIngredients(),
					loadIngredientServings(),
				]);

				let total = emptyMacros();
				const breakdown: any[] = [];

				for (const part of parts) {
					const macros = calculatePartMacros(
						{ ingredient: part.ingredient, quantity: part.quantity, unit: part.unit || "" },
						ingredients,
						servingRows
					);
					if (macros) {
						total = addMacros(total, macros);
						breakdown.push({ 
							ingredient: part.ingredient, 
							quantity: part.quantity, 
							unit: part.unit || "unit",
							macros: formatMacros(macros)
						});
					} else {
						breakdown.push({ 
							ingredient: part.ingredient, 
							error: "Not found in ingredients database" 
						});
					}
				}

				return { 
					content: [{ 
						type: "text", 
						text: JSON.stringify({ total: formatMacros(total), breakdown }, null, 2) 
					}] 
				};
			}

			case "get_targets": {
				const date = (args?.date as string) || getDateString();
				const phases = await loadTargetPhases();
				const activePhase = findActivePhaseRow(phases, date);
				
				if (!activePhase) {
					return { content: [{ type: "text", text: JSON.stringify({ date, message: "No active target phase", phases: [] }) }] };
				}

				const restTargets = findActiveTargets(phases, date, "rest");
				const trainingTargets = findActiveTargets(phases, date, "training");

				const result = {
					date,
					phase: activePhase.phase,
					startDate: activePhase.startDate,
					endDate: activePhase.endDate,
					restDay: restTargets,
					trainingDay: trainingTargets
				};

				return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
			}

			case "set_targets": {
				const phaseName = args?.phaseName as string;
				const startDate = (args?.startDate as string) || getDateString();
				const restDay = args?.restDay as any;
				const trainingDay = args?.trainingDay as any;

				const phases = await loadTargetPhases();

				// End any currently active phases
				const today = getDateString();
				for (const phase of phases) {
					if (!phase.endDate) {
						phase.endDate = today;
					}
				}

				// Helper to create MacroTargets from input
				const createTargets = (input: any): MacroTargets => ({
					kcal: { min: input.kcal || 0, max: input.kcal || null },
					protein: { min: input.protein?.min || 0, max: input.protein?.max || null },
					fat: { min: input.fat?.min || 0, max: input.fat?.max || null },
					carbs: { min: input.carbs?.min || 0, max: input.carbs?.max || null },
					fiber: { min: input.fiber?.min || 0, max: input.fiber?.max || null }
				});

				// Add new phases
				phases.push({
					startDate,
					endDate: null,
					phase: phaseName,
					dayType: "rest",
					targets: createTargets(restDay)
				});

				phases.push({
					startDate,
					endDate: null,
					phase: phaseName,
					dayType: "training",
					targets: createTargets(trainingDay)
				});

				await writeFile(TARGETS_PATH, formatTargetsCSV(phases));

				return { content: [{ type: "text", text: `Created new phase "${phaseName}" starting ${startDate}` }] };
			}

			case "end_target_phase": {
				const endDate = (args?.endDate as string) || getDateString();
				const phases = await loadTargetPhases();

				let endedPhase: string | null = null;
				for (const phase of phases) {
					if (!phase.endDate) {
						phase.endDate = endDate;
						endedPhase = phase.phase;
					}
				}

				if (endedPhase) {
					await writeFile(TARGETS_PATH, formatTargetsCSV(phases));
					return { content: [{ type: "text", text: `Ended phase "${endedPhase}" on ${endDate}` }] };
				}

				return { content: [{ type: "text", text: "No active phase to end" }] };
			}

			case "log_weight": {
				const weight_kg = args?.weight_kg as number;
				const date = (args?.date as string) || getDateString();
				const time = (args?.time as string) || "protocol";
				const notes = (args?.notes as string) || "";

				const weights = await loadWeights();
				
				// Check if entry for this date already exists
				const existingIndex = weights.findIndex(w => w.date === date);
				if (existingIndex >= 0) {
					weights[existingIndex] = { date, weight_kg, time, notes };
				} else {
					weights.push({ date, weight_kg, time, notes });
					weights.sort((a, b) => a.date.localeCompare(b.date));
				}

				await writeFile(WEIGHTS_PATH, formatWeightCSV(weights));

				return { content: [{ type: "text", text: `Logged weight: ${weight_kg} kg on ${date}` }] };
			}

			case "get_weight_history": {
				const days = (args?.days as number) || 30;
				const weights = await loadWeights();
				
				const cutoff = new Date();
				cutoff.setDate(cutoff.getDate() - days);
				const cutoffStr = cutoff.toISOString().split("T")[0];

				const recent = weights.filter(w => w.date >= cutoffStr);
				
				// Calculate 7-day rolling average
				const withAverage = recent.map((entry, index) => {
					const last7 = recent.slice(Math.max(0, index - 6), index + 1);
					const avg = last7.reduce((sum, e) => sum + e.weight_kg, 0) / last7.length;
					return { ...entry, rolling_7day_avg: Math.round(avg * 100) / 100 };
				});

				return { content: [{ type: "text", text: JSON.stringify(withAverage, null, 2) }] };
			}

			case "set_day_type": {
				const date = (args?.date as string) || getDateString();
				const dayType = args?.dayType as DayType;

				const planPath = `${MEALS_BASE_PATH}/${date}.json`;
				const content = await readFile(planPath);
				let plan = content ? parseDayPlan(content) : null;

				if (!plan) {
					plan = { date, dayType, slots: [] };
				} else {
					plan.dayType = dayType;
				}

				await writeFile(planPath, formatDayPlan(plan));

				return { content: [{ type: "text", text: `Set ${date} as ${dayType} day` }] };
			}

			case "get_inventory_lots": {
				const ingredientId = args?.ingredient_id as string | undefined;
				const remindDue = args?.remind_due as boolean | undefined;
				const inStockOnly = args?.in_stock_only !== false;
				const allLots = await loadInventoryLots();
				let lots = allLots;

				if (inStockOnly) {
					lots = lots.filter(l => (l.quantity ?? 0) > 0);
				}

				if (ingredientId) {
					lots = lots.filter(l => l.ingredient_id === ingredientId);
				}

				if (remindDue) {
					lots = filterRemindDueLots(lots);
				}

				const result = lots.map(lot => ({
					...lot,
					urgency: computeUrgency(lot)
				}));

				const payload = {
					count: result.length,
					total_in_file: allLots.length,
					in_stock_count: allLots.filter(l => (l.quantity ?? 0) > 0).length,
					filter: remindDue ? "remind_due" : ingredientId ? "ingredient_id" : "all",
					lots: result
				};

				return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
			}

			case "get_inventory_overview": {
				const sort = ((args?.sort as string) || "frequency") as InventorySortMode;
				const days = (args?.days as number) || 7;
				const anchorDate = getDateString();
				const startBack = new Date(anchorDate + "T12:00:00");
				startBack.setDate(startBack.getDate() - (days - 1));
				const endForward = new Date(anchorDate + "T12:00:00");
				endForward.setDate(endForward.getDate() + (days - 1));

				const [lots, ingredients, servingRows, plansByDate] = await Promise.all([
					loadInventoryLots(),
					loadIngredients(),
					loadIngredientServings(),
					loadPlansByDateRange(
						startBack.toISOString().slice(0, 10),
						endForward.toISOString().slice(0, 10)
					),
				]);

				const overview = buildInventoryOverview(
					lots,
					ingredients,
					servingRows,
					plansByDate,
					anchorDate,
					sort,
					days
				);

				return { content: [{ type: "text", text: JSON.stringify(overview, null, 2) }] };
			}

			case "add_inventory_lot": {
				const lots = await loadInventoryLots();
				const ingredientId = args?.ingredient_id as string;
				const newLot: InventoryLot = {
					id: generateLotId(),
					ingredient_id: ingredientId,
					label: (args?.label as string) || ingredientId.replace(/_/g, " "),
					quantity: args?.quantity as number,
					unit: (args?.unit as string) || "",
					notes: (args?.notes as string) || "",
					remind_on: (args?.remind_on as string) || "",
					...emptyLotFields(),
				};

				lots.push(newLot);
				await saveInventoryLots(lots);

				return { content: [{ type: "text", text: `Added lot ${newLot.id}: ${newLot.label}` }] };
			}

			case "update_inventory_lot": {
				const lotId = args?.id as string;
				const lots = await loadInventoryLots();
				const index = lots.findIndex(l => l.id === lotId);

				if (index === -1) {
					return { content: [{ type: "text", text: `Lot ${lotId} not found` }] };
				}

				const lot = lots[index];
				if (args?.ingredient_id !== undefined) lot.ingredient_id = args.ingredient_id as string;
				if (args?.label !== undefined) lot.label = args.label as string;
				if (args?.quantity !== undefined) lot.quantity = args.quantity as number;
				if (args?.unit !== undefined) lot.unit = args.unit as string;
				if (args?.notes !== undefined) lot.notes = args.notes as string;
				if (args?.remind_on !== undefined) lot.remind_on = args.remind_on as string;

				await saveInventoryLots(lots);
				return { content: [{ type: "text", text: `Updated lot ${lotId}` }] };
			}

			case "delete_inventory_lot": {
				const lotId = args?.id as string;
				const lots = await loadInventoryLots();
				const index = lots.findIndex(l => l.id === lotId);
				if (index === -1) {
					return { content: [{ type: "text", text: `Lot ${lotId} not found` }] };
				}
				const deleted = lots.splice(index, 1)[0];
				await saveInventoryLots(lots);
				return { content: [{ type: "text", text: `Deleted lot ${deleted.id}: ${deleted.label}` }] };
			}

			case "preview_log_inventory": {
				const date = (args?.date as string) || getDateString();
				const loaded = await loadDayPlan(date);
				if (!loaded) return { content: [{ type: "text", text: `No meal plan found for ${date}` }] };

				const { plan } = loaded;
				const slotId = args?.slotId as string;
				const slotName = args?.slotName as string;
				const slot = slotId ? findSlotById(plan, slotId) : slotName ? findSlotByName(plan, slotName) : undefined;
				if (!slot || slot.status !== "planned") {
					return { content: [{ type: "text", text: "Planned meal time not found" }] };
				}

				const [ingredients, servingRows, lots] = await Promise.all([
					loadIngredients(),
					loadIngredientServings(),
					loadInventoryLots(),
				]);

				const entryId = args?.entryId as string | undefined;
				const entryName = args?.entryName as string | undefined;
				let changes;

				if (entryId || entryName) {
					const entry = entryId
						? slot.entries.find(e => e.id === entryId)
						: findEntryInSlot(slot, entryName!);
					if (!entry) return { content: [{ type: "text", text: "Entry not found" }] };

					const partIndex = args?.partIndex as number | undefined;
					let partsOverride: MealPart[] | undefined;
					if (partIndex !== undefined) {
						const part = entry.parts[partIndex];
						if (!part) return { content: [{ type: "text", text: "Part not found" }] };
						const qty = Math.min((args?.quantity as number | undefined) ?? part.quantity, part.quantity);
						partsOverride = [{ ...part, quantity: qty }];
					} else if (args?.quantity !== undefined && entry.type === "ingredient") {
						const part = entry.parts[0];
						if (part) {
							partsOverride = [{ ...part, quantity: Math.min(args.quantity as number, part.quantity) }];
						}
					}

					changes = previewEntryInventoryChanges(entry, ingredients, lots, partsOverride, servingRows);
				} else {
					changes = previewSlotInventoryChanges(slot, ingredients, lots, servingRows);
				}

				const payload = {
					slot: slot.name,
					changes: changes.map(c => ({
						...c,
						summary: formatInventoryChange(c),
					})),
				};

				return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
			}

			case "get_shopping_list": {
				const items = await loadShoppingList();
				return { content: [{ type: "text", text: JSON.stringify({ count: items.length, items }, null, 2) }] };
			}

			case "add_to_shopping_list": {
				const ingredientId = args?.ingredient_id as string;
				const quantity = args?.quantity as number;
				const unit = (args?.unit as string) || "";
				const notes = (args?.notes as string) || "";
				const items = await loadShoppingList();
				const updated = mergeShoppingListItem(items, ingredientId, quantity, unit, notes);
				await saveShoppingList(updated);
				return { content: [{ type: "text", text: `Added ${quantity} ${unit} ${ingredientId} to shopping list` }] };
			}

			case "remove_shopping_list_item": {
				const itemId = args?.id as string;
				const items = await loadShoppingList();
				const index = items.findIndex(i => i.id === itemId);
				if (index === -1) {
					return { content: [{ type: "text", text: `Shopping item ${itemId} not found` }] };
				}
				const removed = items.splice(index, 1)[0];
				await saveShoppingList(items);
				return { content: [{ type: "text", text: `Removed ${removed.ingredient_id} from shopping list` }] };
			}

			case "restock_from_shopping": {
				const itemId = args?.id as string;
				const [items, lots, restockLog] = await Promise.all([
					loadShoppingList(),
					loadInventoryLots(),
					loadRestockLog(),
				]);
				const item = items.find(i => i.id === itemId);
				if (!item) {
					return { content: [{ type: "text", text: `Shopping item ${itemId} not found` }] };
				}

				const result = restockFromShoppingItem(item, lots, {
					label: args?.label as string | undefined,
				});
				await saveInventoryLots(result.lots);
				await saveRestockLog([...restockLog, result.restockEntry]);
				await saveShoppingList(items.filter(i => i.id !== itemId));

				return {
					content: [{
						type: "text",
						text: `Restocked ${item.quantity} ${item.unit} ${item.ingredient_id} → lot ${result.lot.id}${result.merged ? " (merged)" : ""}`,
					}],
				};
			}

			case "generate_shopping_list_from_plans": {
				const start = args?.start as string;
				const end = args?.end as string;
				const [ingredients, servingRows, plansByDate, existing] = await Promise.all([
					loadIngredients(),
					loadIngredientServings(),
					loadPlansByDateRange(start, end),
					loadShoppingList(),
				]);
				const suggested = buildShoppingListFromPlans(plansByDate, start, end, ingredients, servingRows);
				const merged = mergeShoppingListItems(existing, suggested);
				await saveShoppingList(merged);
				return {
					content: [{
						type: "text",
						text: JSON.stringify({
							start,
							end,
							suggested: suggested.length,
							total: merged.length,
							items: merged,
						}, null, 2),
					}],
				};
			}

			case "get_day_plan_presets": {
				const data = await loadDayPlanPresets();
				return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
			}

			case "apply_day_plan_preset": {
				const date = args?.date as string;
				const presetId = args?.presetId as string;
				const replaceExisting = args?.replaceExisting === true;

				const [presetsData, templates] = await Promise.all([
					loadDayPlanPresets(),
					loadMealTemplates(),
				]);
				const preset = presetsData.presets.find(p => p.id === presetId);
				if (!preset) {
					return { content: [{ type: "text", text: `Preset ${presetId} not found` }] };
				}

				const planPath = `${MEALS_BASE_PATH}/${date}.json`;
				const content = await readFile(planPath);
				let plan = content ? parseDayPlan(content) : null;
				if (!plan) plan = { date, dayType: preset.dayType, slots: [] };

				const result = applyDayPlanPreset(plan, preset, templates.templates, replaceExisting);
				await writeFile(planPath, formatDayPlan(result.plan));

				return {
					content: [{
						type: "text",
						text: `Applied preset "${preset.name}" to ${date}. Added: ${result.addedSlotNames.join(", ") || "none"}${result.errors.length ? ". Errors: " + result.errors.join("; ") : ""}`,
					}],
				};
			}

			case "get_period_report": {
				const start = args?.start as string;
				const end = args?.end as string;
				const [plansByDate, weights, ingredients, servingRows, phases] = await Promise.all([
					loadPlansByDateRange(start, end),
					loadWeights(),
					loadIngredients(),
					loadIngredientServings(),
					loadTargetPhases(),
				]);
				const report = buildPeriodReport(start, end, plansByDate, weights, ingredients, servingRows, phases);
				const contributors = buildMacroContributors(report);
				return {
					content: [{
						type: "text",
						text: JSON.stringify({ report, contributors }, null, 2),
					}],
				};
			}

			case "link_lot_to_ingredient": {
				const lotId = args?.id as string;
				const ingredientId = args?.ingredient_id as string;
				const lots = await loadInventoryLots();
				const lot = lots.find(l => l.id === lotId);

				if (!lot) {
					return { content: [{ type: "text", text: `Lot ${lotId} not found` }] };
				}

				lot.ingredient_id = ingredientId;
				await saveInventoryLots(lots);
				return { content: [{ type: "text", text: `Linked ${lot.label} to ${ingredientId}` }] };
			}

			default:
				return { content: [{ type: "text", text: `Unknown tool: ${name}` }] };
		}
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { content: [{ type: "text", text: `Error: ${message}` }] };
	}
});

// List resources
server.setRequestHandler(ListResourcesRequestSchema, async () => ({
	resources: [
		{
			uri: "diet://ingredients",
			name: "Ingredients Database",
			description: "All ingredients with nutritional information",
			mimeType: "application/json"
		},
		{
			uri: "diet://ingredient-servings",
			name: "Ingredient Servings",
			description: "Log units per ingredient (slice, can, scoop, etc.) with gram/ml equivalents",
			mimeType: "application/json"
		},
		{
			uri: "diet://targets",
			name: "Target Phases",
			description: "Macro target phases and history",
			mimeType: "application/json"
		},
		{
			uri: "diet://inventory-lots",
			name: "Inventory Lots",
			description: "Inventory lots linked to ingredients with expiry info",
			mimeType: "application/json"
		},
		{
			uri: "diet://today",
			name: "Today's Plan",
			description: "Current day's meal plan with macros",
			mimeType: "application/json"
		},
		{
			uri: "diet://coach-context",
			name: "Coach Context",
			description: "Bootstrap snapshot: targets, 7-day diet/weight history, today's plan, spine config",
			mimeType: "application/json"
		},
		{
			uri: "diet://day-plan-presets",
			name: "Day Plan Presets",
			description: "Rest day / training day plan templates",
			mimeType: "application/json"
		}
	]
}));

// Read resources
server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
	const { uri } = request.params;

	switch (uri) {
		case "diet://ingredients": {
			const ingredients = await loadIngredients();
			return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(ingredients, null, 2) }] };
		}
		case "diet://ingredient-servings": {
			const servingRows = await loadIngredientServings();
			return {
				contents: [{
					uri,
					mimeType: "application/json",
					text: JSON.stringify(formatServingRowsForApi(servingRows), null, 2),
				}],
			};
		}
		case "diet://targets": {
			const phases = await loadTargetPhases();
			return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(phases, null, 2) }] };
		}
		case "diet://inventory-lots": {
			const lots = await loadInventoryLots();
			return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(lots, null, 2) }] };
		}
		case "diet://today": {
			const date = getDateString();
			const planPath = `${MEALS_BASE_PATH}/${date}.json`;
			const content = await readFile(planPath);
			const plan = content ? parseDayPlan(content) : { date, dayType: "rest", slots: [] };
			return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(plan, null, 2) }] };
		}
		case "diet://coach-context": {
			const result = await buildCoachContext({
				anchorDate: getDateString(),
				historyDays: 7,
				mealsBasePath: MEALS_BASE_PATH,
				readFile,
				loadIngredients,
				loadIngredientServings,
				loadTargetPhases,
				loadWeights,
				loadDailySpine,
			});
			return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(result, null, 2) }] };
		}
		case "diet://day-plan-presets": {
			const data = await loadDayPlanPresets();
			return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(data, null, 2) }] };
		}
		default:
			throw new Error(`Unknown resource: ${uri}`);
	}
});

// Start the server
async function main() {
	const transport = new StdioServerTransport();
	await server.connect(transport);
	console.error("Diet Tracker MCP server running");
}

main().catch(console.error);
