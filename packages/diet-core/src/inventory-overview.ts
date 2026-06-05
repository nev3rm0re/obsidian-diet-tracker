import type { Ingredient } from "./ingredients-csv";
import { getIngredientNutritionBase } from "./ingredients-csv";
import type { IngredientServingRow } from "./ingredient-servings-csv";
import type { InventoryLot } from "./inventory-lots-csv";
import { findLotsForIngredient, formatLotQuantity, isLotOpen } from "./inventory-lots-csv";
import { formatLotDisplay } from "./lot-display";
import type { DayPlan, MealPart } from "./meals-json";
import { getSlotEntries } from "./meals-json";
import { getIngredientDisplayName } from "./ingredient-display";
import { listDatesInclusive } from "./weight-range";

export type InventorySortMode = "frequency" | "macro" | "upcoming";

export interface InventoryPresentRow {
	lot: InventoryLot;
	display: string;
	ingredientName: string;
	isOpen: boolean;
}

export interface InventoryMissingRow {
	ingredientId: string;
	displayName: string;
	reason: "logged" | "planned" | "both";
	usageCount: number;
}

export interface InventoryOverview {
	present: InventoryPresentRow[];
	missingCommon: InventoryMissingRow[];
	sort: InventorySortMode;
}

function collectIngredientIdsFromPlan(plan: DayPlan, loggedOnly: boolean, plannedOnly: boolean): Map<string, number> {
	const counts = new Map<string, number>();

	for (const slot of plan.slots) {
		if (loggedOnly && slot.status !== "logged") continue;
		if (plannedOnly && slot.status !== "planned") continue;
		if (!loggedOnly && !plannedOnly) continue;

		for (const entry of getSlotEntries(slot)) {
			if (!entry.show) continue;
			for (const part of entry.parts) {
				if (part.quantity <= 0) continue;
				counts.set(part.ingredient, (counts.get(part.ingredient) ?? 0) + 1);
			}
		}
	}

	return counts;
}

function collectUsageFromPlans(
	plansByDate: Map<string, DayPlan | null>,
	anchorDate: string,
	days = 7
): Map<string, { logged: number; planned: number }> {
	const usage = new Map<string, { logged: number; planned: number }>();

	const anchor = new Date(anchorDate + "T12:00:00");
	const loggedStart = new Date(anchor);
	loggedStart.setDate(loggedStart.getDate() - (days - 1));
	const loggedStartStr = loggedStart.toISOString().slice(0, 10);

	const plannedEnd = new Date(anchor);
	plannedEnd.setDate(plannedEnd.getDate() + (days - 1));
	const plannedEndStr = plannedEnd.toISOString().slice(0, 10);

	for (const date of listDatesInclusive(loggedStartStr, anchorDate)) {
		const plan = plansByDate.get(date);
		if (!plan) continue;
		for (const [id, count] of collectIngredientIdsFromPlan(plan, true, false)) {
			const row = usage.get(id) ?? { logged: 0, planned: 0 };
			row.logged += count;
			usage.set(id, row);
		}
	}

	for (const date of listDatesInclusive(anchorDate, plannedEndStr)) {
		const plan = plansByDate.get(date);
		if (!plan) continue;
		for (const [id, count] of collectIngredientIdsFromPlan(plan, false, true)) {
			const row = usage.get(id) ?? { logged: 0, planned: 0 };
			row.planned += count;
			usage.set(id, row);
		}
	}

	return usage;
}

function dominantMacro(ingredient: Ingredient): "protein" | "carbs" | "fat" {
	const p = ingredient.protein_g ?? 0;
	const c = ingredient.carbs_g ?? 0;
	const f = ingredient.fat_g ?? 0;
	if (p >= c && p >= f) return "protein";
	if (c >= p && c >= f) return "carbs";
	return "fat";
}

function sortPresentRows(rows: InventoryPresentRow[], mode: InventorySortMode, usage: Map<string, { logged: number; planned: number }>): InventoryPresentRow[] {
	return [...rows].sort((a, b) => {
		if (mode === "upcoming") {
			const upA = usage.get(a.lot.ingredient_id)?.planned ?? 0;
			const upB = usage.get(b.lot.ingredient_id)?.planned ?? 0;
			if (upA !== upB) return upB - upA;
		}
		if (mode === "frequency") {
			const freqA = (usage.get(a.lot.ingredient_id)?.logged ?? 0) + (usage.get(a.lot.ingredient_id)?.planned ?? 0);
			const freqB = (usage.get(b.lot.ingredient_id)?.logged ?? 0) + (usage.get(b.lot.ingredient_id)?.planned ?? 0);
			if (freqA !== freqB) return freqB - freqA;
		}
		return a.ingredientName.localeCompare(b.ingredientName);
	});
}

function sortMissingRows(
	rows: InventoryMissingRow[],
	mode: InventorySortMode,
	ingredients: Ingredient[]
): InventoryMissingRow[] {
	if (mode === "macro") {
		const order = { protein: 0, carbs: 1, fat: 2 };
		return [...rows].sort((a, b) => {
			const ingA = ingredients.find(i => i.ingredient === a.ingredientId);
			const ingB = ingredients.find(i => i.ingredient === b.ingredientId);
			const macroA = ingA ? dominantMacro(ingA) : "carbs";
			const macroB = ingB ? dominantMacro(ingB) : "carbs";
			if (order[macroA] !== order[macroB]) return order[macroA] - order[macroB];
			return b.usageCount - a.usageCount;
		});
	}
	return [...rows].sort((a, b) => b.usageCount - a.usageCount);
}

export function buildInventoryOverview(
	lots: InventoryLot[],
	ingredients: Ingredient[],
	servingRows: IngredientServingRow[],
	plansByDate: Map<string, DayPlan | null>,
	anchorDate: string,
	sort: InventorySortMode = "frequency",
	days = 7
): InventoryOverview {
	const usage = collectUsageFromPlans(plansByDate, anchorDate, days);
	const inStockIds = new Set(
		lots.filter(l => (l.quantity ?? 0) > 0 && l.ingredient_id).map(l => l.ingredient_id)
	);

	const present: InventoryPresentRow[] = lots
		.filter(l => (l.quantity ?? 0) > 0)
		.map(lot => {
			const ing = ingredients.find(i => i.ingredient === lot.ingredient_id);
			return {
				lot,
				display: formatLotDisplay(lot, ing, servingRows),
				ingredientName: ing ? getIngredientDisplayName(ing) : lot.ingredient_id,
				isOpen: isLotOpen(lot),
			};
		});

	const missingCommon: InventoryMissingRow[] = [];
	for (const [ingredientId, counts] of usage) {
		if (inStockIds.has(ingredientId)) continue;
		const total = counts.logged + counts.planned;
		if (total <= 0) continue;
		const ing = ingredients.find(i => i.ingredient === ingredientId);
		missingCommon.push({
			ingredientId,
			displayName: ing ? getIngredientDisplayName(ing) : ingredientId.replace(/_/g, " "),
			reason: counts.logged > 0 && counts.planned > 0 ? "both" : counts.logged > 0 ? "logged" : "planned",
			usageCount: total,
		});
	}

	return {
		present: sortPresentRows(present, sort, usage),
		missingCommon: sortMissingRows(missingCommon, sort, ingredients),
		sort,
	};
}

/** Scan planned parts in a date range for shopping list suggestions. */
export function collectPlannedPartsFromPlans(
	plansByDate: Map<string, DayPlan | null>,
	start: string,
	end: string
): MealPart[] {
	const parts: MealPart[] = [];
	for (const date of listDatesInclusive(start, end)) {
		const plan = plansByDate.get(date);
		if (!plan) continue;
		for (const slot of plan.slots) {
			if (slot.status !== "planned") continue;
			for (const entry of getSlotEntries(slot)) {
				if (!entry.show) continue;
				for (const part of entry.parts) {
					if (part.quantity > 0) parts.push({ ...part });
				}
			}
		}
	}
	return parts;
}

export function macroGroupLabel(ingredient: Ingredient): string {
	const base = getIngredientNutritionBase(ingredient);
	const macro = dominantMacro(ingredient);
	return `${macro} (${base})`;
}
