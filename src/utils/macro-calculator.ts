// Macro Calculator - Calculate nutritional values from ingredients database

import type { Ingredient } from "./ingredients-csv";
import type { MealPart, Meal, MealSlot, DayPlan } from "./meals-json";

export interface Macros {
	kcal: number;
	protein: number;
	fat: number;
	carbs: number;
	fiber: number;
}

export function emptyMacros(): Macros {
	return { kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0 };
}

export function addMacros(a: Macros, b: Macros): Macros {
	return {
		kcal: a.kcal + b.kcal,
		protein: a.protein + b.protein,
		fat: a.fat + b.fat,
		carbs: a.carbs + b.carbs,
		fiber: a.fiber + b.fiber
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

export function calculatePartMacros(part: MealPart, ingredientsDB: Ingredient[]): Macros | null {
	const ingredient = ingredientsDB.find(i => i.ingredient === part.ingredient);
	if (!ingredient) return null;
	
	const multiplier = calculateMultiplier(part.quantity, part.unit, ingredient.unit);
	
	return {
		kcal: (ingredient.kcal ?? 0) * multiplier,
		protein: (ingredient.protein_g ?? 0) * multiplier,
		fat: (ingredient.fat_g ?? 0) * multiplier,
		carbs: (ingredient.carbs_g ?? 0) * multiplier,
		fiber: (ingredient.fiber_g ?? 0) * multiplier
	};
}

export function calculateMealMacros(meal: Meal, ingredientsDB: Ingredient[]): Macros {
	let total = emptyMacros();
	
	for (const part of meal.parts) {
		const partMacros = calculatePartMacros(part, ingredientsDB);
		if (partMacros) {
			total = addMacros(total, partMacros);
		}
	}
	
	return total;
}

export function calculateSlotMacros(slot: MealSlot, ingredientsDB: Ingredient[], onlyShown: boolean = true): Macros {
	let total = emptyMacros();
	
	for (const meal of slot.meals) {
		if (onlyShown && !meal.show) continue;
		total = addMacros(total, calculateMealMacros(meal, ingredientsDB));
	}
	
	return total;
}

export function calculateDayTotals(plan: DayPlan, ingredientsDB: Ingredient[]): { eaten: Macros; projected: Macros } {
	let eaten = emptyMacros();
	let projected = emptyMacros();
	
	for (const slot of plan.slots) {
		const slotMacros = calculateSlotMacros(slot, ingredientsDB, true);
		
		if (slot.status === "logged") {
			eaten = addMacros(eaten, slotMacros);
		}
		projected = addMacros(projected, slotMacros);
	}
	
	return { eaten, projected };
}

export function formatMacroValue(value: number, decimals: number = 1): string {
	return value.toFixed(decimals);
}

export function formatMacroRow(macros: Macros): string {
	return `${formatMacroValue(macros.kcal, 0)} | ${formatMacroValue(macros.protein)}g | ${formatMacroValue(macros.fat)}g | ${formatMacroValue(macros.carbs)}g | ${formatMacroValue(macros.fiber)}g`;
}
