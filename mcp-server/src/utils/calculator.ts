// Macro Calculator for Diet Tracker MCP

import type { Ingredient, MealPart, Meal, MealSlot, DayPlan, Macros, SlotEntry } from "./types.js";

const ETHANOL_DENSITY_G_PER_ML = 0.789;
const NUTRITION_STANDARD_AMOUNT = 100;

function getIngredientNutritionBase(ingredient: Ingredient): "g" | "ml" {
	if (ingredient.nutrition_base) return ingredient.nutrition_base;
	return ingredient.unit.toLowerCase().includes("ml") ? "ml" : "g";
}

function getIngredientNutritionPer(ingredient: Ingredient): number {
	return ingredient.nutrition_per ?? NUTRITION_STANDARD_AMOUNT;
}

function calculatePartVolumeMl(part: MealPart, ingredient: Ingredient): number | null {
	if (getIngredientNutritionBase(ingredient) !== "ml") return null;

	const partUnit = part.unit.toLowerCase();
	if (partUnit === "ml") return part.quantity;
	if (partUnit === "l") return part.quantity * 1000;

	const multiplier = calculateMultiplier(part.quantity, part.unit, ingredient.unit);
	return multiplier * getIngredientNutritionPer(ingredient);
}

function calculatePartAlcoholG(part: MealPart, ingredient: Ingredient): number {
	const abv = ingredient.abv_pct;
	if (abv == null || abv <= 0) return 0;

	const volumeMl = calculatePartVolumeMl(part, ingredient);
	if (volumeMl == null || volumeMl <= 0) return 0;

	return volumeMl * (abv / 100) * ETHANOL_DENSITY_G_PER_ML;
}

export function getSlotEntries(slot: MealSlot): SlotEntry[] {
	return slot.entries ?? [];
}

export function emptyMacros(): Macros {
	return { kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0, alcohol_g: 0 };
}

export function addMacros(a: Macros, b: Macros): Macros {
	return {
		kcal: a.kcal + b.kcal,
		protein: a.protein + b.protein,
		fat: a.fat + b.fat,
		carbs: a.carbs + b.carbs,
		fiber: a.fiber + b.fiber,
		alcohol_g: a.alcohol_g + b.alcohol_g,
	};
}

function parseUnitBase(unit: string): { value: number; type: string } {
	const match = unit.match(/^(\d+(?:\.\d+)?)\s*(.+)$/);
	if (match) {
		return { value: parseFloat(match[1]), type: match[2].toLowerCase() };
	}
	const countMatch = unit.match(/^1\s*(.+)$/);
	if (countMatch) {
		return { value: 1, type: countMatch[1].toLowerCase() };
	}
	return { value: 1, type: unit.toLowerCase() };
}

function convertToGrams(value: number, unit: string): number {
	const u = unit.toLowerCase();
	if (u.includes("kg")) return value * 1000;
	if (u.includes("mg")) return value / 1000;
	if (u.includes("l") && !u.includes("ml")) return value * 1000;
	return value;
}

export function calculateMultiplier(partQuantity: number, partUnit: string, ingredientUnit: string): number {
	const ingredientBase = parseUnitBase(ingredientUnit);
	const partUnitLower = partUnit.toLowerCase();
	
	if (partUnitLower === ingredientBase.type || 
		partUnitLower === ingredientUnit.toLowerCase() ||
		partUnitLower === "unit" || 
		partUnitLower === "") {
		return partQuantity / ingredientBase.value;
	}
	
	const weightUnits = ["g", "kg", "mg", "ml", "l"];
	const partIsWeight = weightUnits.some(u => partUnitLower.includes(u));
	const ingredientIsWeight = weightUnits.some(u => ingredientBase.type.includes(u));
	
	if (partIsWeight && ingredientIsWeight) {
		const partGrams = convertToGrams(partQuantity, partUnitLower);
		const ingredientGrams = convertToGrams(ingredientBase.value, ingredientBase.type);
		return partGrams / ingredientGrams;
	}
	
	return partQuantity;
}

export function calculatePartMacros(part: MealPart, ingredients: Ingredient[]): Macros | null {
	const ingredient = ingredients.find(i => i.ingredient === part.ingredient);
	if (!ingredient) return null;
	
	const multiplier = calculateMultiplier(part.quantity, part.unit, ingredient.unit);
	
	return {
		kcal: (ingredient.kcal ?? 0) * multiplier,
		protein: (ingredient.protein_g ?? 0) * multiplier,
		fat: (ingredient.fat_g ?? 0) * multiplier,
		carbs: (ingredient.carbs_g ?? 0) * multiplier,
		fiber: (ingredient.fiber_g ?? 0) * multiplier,
		alcohol_g: calculatePartAlcoholG(part, ingredient),
	};
}

export function calculateEntryMacros(entry: SlotEntry, ingredients: Ingredient[]): Macros {
	let total = emptyMacros();
	for (const part of entry.parts) {
		if (part.quantity <= 0) continue;
		const partMacros = calculatePartMacros(part, ingredients);
		if (partMacros) total = addMacros(total, partMacros);
	}
	return total;
}

/** @deprecated Use calculateEntryMacros */
export function calculateMealMacros(meal: Meal, ingredients: Ingredient[]): Macros {
	let total = emptyMacros();
	
	for (const part of meal.parts) {
		const partMacros = calculatePartMacros(part, ingredients);
		if (partMacros) {
			total = addMacros(total, partMacros);
		}
	}
	
	return total;
}

export function calculateSlotMacros(slot: MealSlot, ingredients: Ingredient[], onlyShown: boolean = true): Macros {
	let total = emptyMacros();

	for (const entry of getSlotEntries(slot)) {
		if (onlyShown && !entry.show) continue;
		total = addMacros(total, calculateEntryMacros(entry, ingredients));
	}

	return total;
}

export function calculateDayTotals(plan: DayPlan, ingredients: Ingredient[]): { eaten: Macros; projected: Macros } {
	let eaten = emptyMacros();
	let projected = emptyMacros();

	for (const slot of plan.slots) {
		if (slot.status === "logged") {
			eaten = addMacros(eaten, calculateSlotMacros(slot, ingredients, true));
		} else {
			projected = addMacros(projected, calculateSlotMacros(slot, ingredients, true));
		}
	}

	return { eaten, projected };
}

export function formatMacros(macros: Macros): string {
	const base = `${macros.kcal.toFixed(0)} kcal | ${macros.protein.toFixed(1)}g P | ${macros.fat.toFixed(1)}g F | ${macros.carbs.toFixed(1)}g C | ${macros.fiber.toFixed(1)}g Fiber`;
	if (macros.alcohol_g > 0) {
		return `${base} | Alcohol ${macros.alcohol_g.toFixed(1)}g`;
	}
	return base;
}
