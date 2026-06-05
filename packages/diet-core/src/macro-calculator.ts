// Macro Calculator - Calculate nutritional values from ingredients database

import { calculatePartAlcoholG } from "./alcohol-calculator";
import type { Ingredient } from "./ingredients-csv";
import type { IngredientServingRow } from "./ingredient-servings-csv";
import { calculatePartMultiplier } from "./part-unit-control";
import type { MealPart, MealSlot, DayPlan, SlotEntry } from "./meals-json";
import { getSlotEntries } from "./meals-json";
import { getEntryServings } from "./meal-servings";

export interface Macros {
	kcal: number;
	protein: number;
	fat: number;
	carbs: number;
	fiber: number;
	/** Grams of pure ethanol (from abv_pct × volume). */
	alcohol_g: number;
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

export function subtractMacros(a: Macros, b: Macros): Macros {
	return {
		kcal: a.kcal - b.kcal,
		protein: a.protein - b.protein,
		fat: a.fat - b.fat,
		carbs: a.carbs - b.carbs,
		fiber: a.fiber - b.fiber,
		alcohol_g: a.alcohol_g - b.alcohol_g,
	};
}

export function parseUnitBase(unit: string): { value: number; type: string } {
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

function convertToGrams(value: number, unit: string): number {
	const u = unit.toLowerCase();
	if (u.includes("kg")) return value * 1000;
	if (u.includes("mg")) return value / 1000;
	if (u.includes("l") && !u.includes("ml")) return value * 1000;
	return value;
}

export function calculatePartMacros(
	part: MealPart,
	ingredientsDB: Ingredient[],
	servingRows: IngredientServingRow[] = []
): Macros | null {
	const ingredient = ingredientsDB.find(i => i.ingredient === part.ingredient);
	if (!ingredient) return null;

	const multiplier = calculatePartMultiplier(part, ingredient, servingRows);

	return {
		kcal: (ingredient.kcal ?? 0) * multiplier,
		protein: (ingredient.protein_g ?? 0) * multiplier,
		fat: (ingredient.fat_g ?? 0) * multiplier,
		carbs: (ingredient.carbs_g ?? 0) * multiplier,
		fiber: (ingredient.fiber_g ?? 0) * multiplier,
		alcohol_g: calculatePartAlcoholG(part, ingredient, servingRows),
	};
}

export function calculateEntryMacros(
	entry: SlotEntry,
	ingredientsDB: Ingredient[],
	servingRows: IngredientServingRow[] = []
): Macros {
	let total = emptyMacros();
	for (const part of entry.parts) {
		if (part.quantity <= 0) continue;
		const partMacros = calculatePartMacros(part, ingredientsDB, servingRows);
		if (partMacros) {
			total = addMacros(total, partMacros);
		}
	}
	const servings = getEntryServings(entry);
	if (servings !== 1) {
		total = {
			kcal: total.kcal * servings,
			protein: total.protein * servings,
			fat: total.fat * servings,
			carbs: total.carbs * servings,
			fiber: total.fiber * servings,
			alcohol_g: total.alcohol_g * servings,
		};
	}
	return total;
}

export function calculateSlotMacros(
	slot: MealSlot,
	ingredientsDB: Ingredient[],
	onlyShown: boolean = true,
	servingRows: IngredientServingRow[] = []
): Macros {
	let total = emptyMacros();
	for (const entry of getSlotEntries(slot)) {
		if (onlyShown && !entry.show) continue;
		total = addMacros(total, calculateEntryMacros(entry, ingredientsDB, servingRows));
	}
	return total;
}

export function calculateDayTotals(
	plan: DayPlan,
	ingredientsDB: Ingredient[],
	servingRows: IngredientServingRow[] = []
): { eaten: Macros; projected: Macros } {
	let eaten = emptyMacros();
	let projected = emptyMacros();

	for (const slot of plan.slots) {
		if (slot.status === "logged") {
			eaten = addMacros(eaten, calculateSlotMacros(slot, ingredientsDB, true, servingRows));
		} else {
			projected = addMacros(projected, calculateSlotMacros(slot, ingredientsDB, true, servingRows));
		}
	}

	return { eaten, projected };
}

export function formatMacroValue(value: number, decimals: number = 1): string {
	return value.toFixed(decimals);
}

export function formatAlcoholG(alcoholG: number, decimals: number = 1): string {
	if (alcoholG <= 0) return "—";
	return `${formatMacroValue(alcoholG, decimals)}g`;
}

/** Consumed (logged) and projected (logged + planned) ethanol in grams; null if none today. */
export function getDayAlcoholTotals(
	eaten: Macros,
	planned: Macros
): { consumed: number; projected: number } | null {
	const projected = eaten.alcohol_g + planned.alcohol_g;
	if (projected <= 0) return null;
	return { consumed: eaten.alcohol_g, projected };
}

export function formatMacroRow(macros: Macros): string {
	return `${formatMacroValue(macros.kcal, 0)} | ${formatMacroValue(macros.protein)}g | ${formatMacroValue(macros.fat)}g | ${formatMacroValue(macros.carbs)}g | ${formatMacroValue(macros.fiber)}g`;
}

export function formatMacros(macros: Macros): string {
	const base = `${macros.kcal.toFixed(0)} kcal | ${macros.protein.toFixed(1)}g P | ${macros.fat.toFixed(1)}g F | ${macros.carbs.toFixed(1)}g C | ${macros.fiber.toFixed(1)}g Fiber`;
	if (macros.alcohol_g > 0) {
		return `${base} | Alcohol ${macros.alcohol_g.toFixed(1)}g`;
	}
	return base;
}
