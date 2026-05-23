#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
	CallToolRequestSchema,
	ListToolsRequestSchema,
	ListResourcesRequestSchema,
	ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import * as fs from "fs/promises";
import * as path from "path";

import type { 
	DayPlan, DayType, Ingredient, MealPart, Meal, MealSlot, 
	TargetPhase, WeightEntry, MacroTargets 
} from "./utils/types.js";
import {
	parseIngredientsCSV, formatIngredientsCSV,
	parseDayPlan, formatDayPlan,
	parseTargetsCSV, formatTargetsCSV, findActiveTargets, findActivePhase,
	parseWeightsCSV, formatWeightsCSV,
	parseInventoryCSV, formatInventoryCSV,
} from "./utils/parsers.js";
import {
	calculatePartMacros, calculateMealMacros, calculateSlotMacros, 
	calculateDayTotals, formatMacros, emptyMacros
} from "./utils/calculator.js";

// Configuration from environment
const VAULT_PATH = process.env.VAULT_PATH || process.env.HOME + "/Obsidian";
const INGREDIENTS_PATH = process.env.INGREDIENTS_PATH || "Persona/Diet/ingredients.csv";
const MEALS_BASE_PATH = process.env.MEALS_BASE_PATH || "Persona/Diet/days";
const TARGETS_PATH = process.env.TARGETS_PATH || "Persona/Diet/targets.csv";
const WEIGHTS_PATH = process.env.WEIGHTS_PATH || "Persona/Diet/weights.csv";
const INVENTORY_PATH = process.env.INVENTORY_PATH || "Persona/Diet/inventory.csv";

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

async function loadTargetPhases(): Promise<TargetPhase[]> {
	const content = await readFile(TARGETS_PATH);
	return content ? parseTargetsCSV(content) : [];
}

async function loadWeights(): Promise<WeightEntry[]> {
	const content = await readFile(WEIGHTS_PATH);
	return content ? parseWeightsCSV(content) : [];
}

function generateId(): string {
	return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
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
			description: "Add a new meal slot (e.g., Breakfast, Lunch) to a day's plan",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format" },
					name: { type: "string", description: "Slot name (e.g., 'Breakfast', 'Lunch')" },
					plannedTime: { type: "string", description: "Planned time (e.g., '08:30')" }
				},
				required: ["name"]
			}
		},
		{
			name: "add_meal_to_slot",
			description: "Add a meal with ingredients to a slot. Calculates macros automatically from ingredients database.",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format" },
					slotName: { type: "string", description: "Name of the slot to add meal to" },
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
			description: "Mark a meal slot as eaten/logged. Records the time and optionally adjusts quantities.",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format" },
					slotName: { type: "string", description: "Name of the slot to log" },
					time: { type: "string", description: "Time eaten (e.g., '12:30'). Defaults to current time." }
				},
				required: ["slotName"]
			}
		},
		{
			name: "update_meal",
			description: "Update an existing meal by replacing its ingredients entirely",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format" },
					slotName: { type: "string", description: "Name of the slot containing the meal" },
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
					slotName: { type: "string", description: "Name of the slot" },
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
					slotName: { type: "string", description: "Name of the slot" },
					mealName: { type: "string", description: "Name of the meal" },
					ingredient: { type: "string", description: "Ingredient name to remove" }
				},
				required: ["slotName", "mealName", "ingredient"]
			}
		},
		{
			name: "delete_meal",
			description: "Delete a meal from a slot",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format" },
					slotName: { type: "string", description: "Name of the slot" },
					mealName: { type: "string", description: "Name of the meal to delete" }
				},
				required: ["slotName", "mealName"]
			}
		},
		{
			name: "delete_slot",
			description: "Delete an entire meal slot from a day",
			inputSchema: {
				type: "object",
				properties: {
					date: { type: "string", description: "Date in YYYY-MM-DD format" },
					slotName: { type: "string", description: "Name of the slot to delete" }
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
				const ingredients = await loadIngredients();
				const phases = await loadTargetPhases();
				
				if (!plan) {
					return { content: [{ type: "text", text: JSON.stringify({ date, message: "No meal plan for this date", slots: [] }) }] };
				}

				const { eaten, projected } = calculateDayTotals(plan, ingredients);
				const activePhase = findActivePhase(phases, date);
				const targets = activePhase ? findActiveTargets(phases, date, plan.dayType) : null;

				const result = {
					date: plan.date,
					dayType: plan.dayType,
					phase: activePhase?.phase || null,
					slots: plan.slots.map(slot => ({
						...slot,
						macros: calculateSlotMacros(slot, ingredients)
					})),
					totals: {
						eaten: formatMacros(eaten),
						projected: formatMacros(projected),
						targets: targets ? {
							kcal: `${targets.kcal.min}${targets.kcal.max ? `-${targets.kcal.max}` : "+"}`,
							protein: `${targets.protein.min}-${targets.protein.max}g`,
							fat: `${targets.fat.min}-${targets.fat.max}g`,
							carbs: `${targets.carbs.min}${targets.carbs.max ? `-${targets.carbs.max}` : "+"}g`,
							fiber: `${targets.fiber.min}-${targets.fiber.max}g`
						} : null
					}
				};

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

				const newSlot: MealSlot = {
					id: generateId(),
					name: slotName,
					status: "planned",
					plannedTime,
					meals: []
				};

				plan.slots.push(newSlot);
				await writeFile(planPath, formatDayPlan(plan));

				return { content: [{ type: "text", text: `Added slot "${slotName}" to ${date}` }] };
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

				let slot = plan.slots.find(s => s.name.toLowerCase() === slotName.toLowerCase());
				if (!slot) {
					slot = { id: generateId(), name: slotName, status: "planned", meals: [] };
					plan.slots.push(slot);
				}

				const ingredients = await loadIngredients();
				const newMeal: Meal = {
					id: generateId(),
					name: mealName,
					show: true,
					parts: parts.map(p => ({ ingredient: p.ingredient, quantity: p.quantity, unit: p.unit || "" }))
				};

				slot.meals.push(newMeal);
				await writeFile(planPath, formatDayPlan(plan));

				const mealMacros = calculateMealMacros(newMeal, ingredients);
				return { 
					content: [{ 
						type: "text", 
						text: `Added meal "${mealName}" to ${slotName}.\nMacros: ${formatMacros(mealMacros)}` 
					}] 
				};
			}

			case "log_meal_slot": {
				const date = (args?.date as string) || getDateString();
				const slotName = args?.slotName as string;
				const time = (args?.time as string) || new Date().toTimeString().slice(0, 5);

				const planPath = `${MEALS_BASE_PATH}/${date}.json`;
				const content = await readFile(planPath);
				const plan = content ? parseDayPlan(content) : null;

				if (!plan) {
					return { content: [{ type: "text", text: `No meal plan found for ${date}` }] };
				}

				const slot = plan.slots.find(s => s.name.toLowerCase() === slotName.toLowerCase());
				if (!slot) {
					return { content: [{ type: "text", text: `Slot "${slotName}" not found` }] };
				}

				slot.status = "logged";
				slot.loggedAt = time;
				await writeFile(planPath, formatDayPlan(plan));

				const ingredients = await loadIngredients();
				const slotMacros = calculateSlotMacros(slot, ingredients);
				return { 
					content: [{ 
						type: "text", 
						text: `Logged "${slotName}" at ${time}.\nMacros: ${formatMacros(slotMacros)}` 
					}] 
				};
			}

			case "update_meal": {
				const date = (args?.date as string) || getDateString();
				const slotName = args?.slotName as string;
				const mealName = args?.mealName as string;
				const newParts = (args?.newParts as MealPart[]) || [];

				const planPath = `${MEALS_BASE_PATH}/${date}.json`;
				const content = await readFile(planPath);
				const plan = content ? parseDayPlan(content) : null;

				if (!plan) {
					return { content: [{ type: "text", text: `No meal plan found for ${date}` }] };
				}

				const slot = plan.slots.find(s => s.name.toLowerCase() === slotName.toLowerCase());
				if (!slot) {
					return { content: [{ type: "text", text: `Slot "${slotName}" not found` }] };
				}

				const meal = slot.meals.find(m => m.name.toLowerCase() === mealName.toLowerCase());
				if (!meal) {
					return { content: [{ type: "text", text: `Meal "${mealName}" not found in slot "${slotName}"` }] };
				}

				meal.parts = newParts.map(p => ({ ingredient: p.ingredient, quantity: p.quantity, unit: p.unit || "" }));
				await writeFile(planPath, formatDayPlan(plan));

				const ingredients = await loadIngredients();
				const mealMacros = calculateMealMacros(meal, ingredients);
				return { 
					content: [{ 
						type: "text", 
						text: `Updated meal "${mealName}".\nNew macros: ${formatMacros(mealMacros)}` 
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

				const planPath = `${MEALS_BASE_PATH}/${date}.json`;
				const content = await readFile(planPath);
				const plan = content ? parseDayPlan(content) : null;

				if (!plan) {
					return { content: [{ type: "text", text: `No meal plan found for ${date}` }] };
				}

				const slot = plan.slots.find(s => s.name.toLowerCase() === slotName.toLowerCase());
				if (!slot) {
					return { content: [{ type: "text", text: `Slot "${slotName}" not found` }] };
				}

				const meal = slot.meals.find(m => m.name.toLowerCase() === mealName.toLowerCase());
				if (!meal) {
					return { content: [{ type: "text", text: `Meal "${mealName}" not found` }] };
				}

				const part = meal.parts.find(p => p.ingredient.toLowerCase() === ingredientName.toLowerCase());
				if (!part) {
					return { content: [{ type: "text", text: `Ingredient "${ingredientName}" not found in meal "${mealName}"` }] };
				}

				part.quantity = quantity;
				if (unit !== undefined) part.unit = unit;
				await writeFile(planPath, formatDayPlan(plan));

				const ingredients = await loadIngredients();
				const partMacros = calculatePartMacros(part, ingredients);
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

				const planPath = `${MEALS_BASE_PATH}/${date}.json`;
				const content = await readFile(planPath);
				const plan = content ? parseDayPlan(content) : null;

				if (!plan) {
					return { content: [{ type: "text", text: `No meal plan found for ${date}` }] };
				}

				const slot = plan.slots.find(s => s.name.toLowerCase() === slotName.toLowerCase());
				if (!slot) {
					return { content: [{ type: "text", text: `Slot "${slotName}" not found` }] };
				}

				const meal = slot.meals.find(m => m.name.toLowerCase() === mealName.toLowerCase());
				if (!meal) {
					return { content: [{ type: "text", text: `Meal "${mealName}" not found` }] };
				}

				const partIndex = meal.parts.findIndex(p => p.ingredient.toLowerCase() === ingredientName.toLowerCase());
				if (partIndex === -1) {
					return { content: [{ type: "text", text: `Ingredient "${ingredientName}" not found in meal "${mealName}"` }] };
				}

				const removed = meal.parts.splice(partIndex, 1)[0];
				await writeFile(planPath, formatDayPlan(plan));

				return { content: [{ type: "text", text: `Removed ${removed.ingredient} from meal "${mealName}"` }] };
			}

			case "delete_meal": {
				const date = (args?.date as string) || getDateString();
				const slotName = args?.slotName as string;
				const mealName = args?.mealName as string;

				const planPath = `${MEALS_BASE_PATH}/${date}.json`;
				const content = await readFile(planPath);
				const plan = content ? parseDayPlan(content) : null;

				if (!plan) {
					return { content: [{ type: "text", text: `No meal plan found for ${date}` }] };
				}

				const slot = plan.slots.find(s => s.name.toLowerCase() === slotName.toLowerCase());
				if (!slot) {
					return { content: [{ type: "text", text: `Slot "${slotName}" not found` }] };
				}

				const mealIndex = slot.meals.findIndex(m => m.name.toLowerCase() === mealName.toLowerCase());
				if (mealIndex === -1) {
					return { content: [{ type: "text", text: `Meal "${mealName}" not found` }] };
				}

				slot.meals.splice(mealIndex, 1);
				await writeFile(planPath, formatDayPlan(plan));

				return { content: [{ type: "text", text: `Deleted meal "${mealName}" from slot "${slotName}"` }] };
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
					return { content: [{ type: "text", text: `Slot "${slotName}" not found` }] };
				}

				plan.slots.splice(slotIndex, 1);
				await writeFile(planPath, formatDayPlan(plan));

				return { content: [{ type: "text", text: `Deleted slot "${slotName}" from ${date}` }] };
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
					notes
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
				const ingredients = await loadIngredients();
				
				let total = emptyMacros();
				const breakdown: any[] = [];

				for (const part of parts) {
					const macros = calculatePartMacros(
						{ ingredient: part.ingredient, quantity: part.quantity, unit: part.unit || "" }, 
						ingredients
					);
					if (macros) {
						total.kcal += macros.kcal;
						total.protein += macros.protein;
						total.fat += macros.fat;
						total.carbs += macros.carbs;
						total.fiber += macros.fiber;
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
				const activePhase = findActivePhase(phases, date);
				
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

				await writeFile(WEIGHTS_PATH, formatWeightsCSV(weights));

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
			uri: "diet://targets",
			name: "Target Phases",
			description: "Macro target phases and history",
			mimeType: "application/json"
		},
		{
			uri: "diet://today",
			name: "Today's Plan",
			description: "Current day's meal plan with macros",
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
		case "diet://targets": {
			const phases = await loadTargetPhases();
			return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(phases, null, 2) }] };
		}
		case "diet://today": {
			const date = getDateString();
			const planPath = `${MEALS_BASE_PATH}/${date}.json`;
			const content = await readFile(planPath);
			const plan = content ? parseDayPlan(content) : { date, dayType: "rest", slots: [] };
			return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(plan, null, 2) }] };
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
