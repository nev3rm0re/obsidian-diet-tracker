import type { Ingredient } from "./ingredients-csv";
import { getIngredientNutritionBase } from "./ingredients-csv";
import type { IngredientServingRow } from "./ingredient-servings-csv";
import { resolvePartServing } from "./ingredient-serving-resolver";
import { getIngredientDisplayName } from "./ingredient-display";
import {
	addMacros,
	calculateDayTotals,
	calculatePartMacros,
	emptyMacros,
	type Macros,
} from "./macro-calculator";
import type { DayPlan, MealPart } from "./meals-json";
import { toBaseQuantity, type BaseUnit } from "./serving-units";
import { getWeightOnOrBefore, impliedKcalForWeightChangeKg, KCAL_PER_KG_BODY_MASS, listDatesInclusive } from "./weight-range";
import type { WeightEntry } from "./csv";
import { get7DayAverageForDate } from "./weight-stats";
import type { TargetPhase } from "./targets-csv";
import { buildPeriodTargetsSummary, type PeriodTargetsSummary } from "./period-targets";

export interface IngredientUsageRow {
	ingredientId: string;
	displayName: string;
	kcal: number;
	protein: number;
	fat: number;
	carbs: number;
	/** e.g. "4 × 1egg", "350 g" */
	quantityLabel: string;
}

export interface PeriodDayRow {
	date: string;
	hasPlan: boolean;
	eaten: Macros;
	weightKg: number | null;
	weightDeltaFromPrevious: number | null;
}

export interface PeriodReport {
	start: string;
	end: string;
	days: PeriodDayRow[];
	daysWithFood: number;
	totalEaten: Macros;
	avgDailyKcal: number | null;
	ingredients: IngredientUsageRow[];
	weightStartKg: number | null;
	weightEndKg: number | null;
	weightStartDate: string | null;
	weightEndDate: string | null;
	weightDeltaKg: number | null;
	weightAvg7Start: number | null;
	weightAvg7End: number | null;
	impliedKcalForDelta: number | null;
	targets: PeriodTargetsSummary | null;
}

function partKey(part: MealPart): string {
	return `${part.ingredient}\0${part.unit}`;
}

interface IngredientAggregateRow {
	ingredientId: string;
	baseUnit: BaseUnit | null;
	baseAmount: number;
	/** Raw part unit when not merged to base g/ml. */
	servingUnit: string;
	kcal: number;
	protein: number;
	fat: number;
	carbs: number;
}

/** Merge parts that share the same ingredient + nutrition base (e.g. 300 ml and 300 × 100ml milk). */
export function partToIngredientAggregate(
	part: MealPart,
	macros: { kcal: number; protein: number; fat: number; carbs: number },
	ingredients: Ingredient[],
	servingRows: IngredientServingRow[]
): { key: string; row: IngredientAggregateRow } {
	const ingredient = ingredients.find(i => i.ingredient === part.ingredient);
	if (!ingredient) {
		return {
			key: partKey(part),
			row: {
				ingredientId: part.ingredient,
				baseUnit: null,
				baseAmount: part.quantity,
				servingUnit: part.unit,
				...macros,
			},
		};
	}

	const nutritionBase = getIngredientNutritionBase(ingredient);
	const serving = resolvePartServing(part, ingredient, servingRows);
	if (serving.baseUnit === nutritionBase) {
		const { amount } = toBaseQuantity(part.quantity, serving);
		return {
			key: `${part.ingredient}\0${nutritionBase}`,
			row: {
				ingredientId: part.ingredient,
				baseUnit: nutritionBase,
				baseAmount: amount,
				servingUnit: nutritionBase,
				...macros,
			},
		};
	}

	return {
		key: partKey(part),
		row: {
			ingredientId: part.ingredient,
			baseUnit: null,
			baseAmount: part.quantity,
			servingUnit: part.unit,
			...macros,
		},
	};
}

function formatAggregateQuantity(row: IngredientAggregateRow): string {
	if (row.baseUnit === "ml") {
		return `${Math.round(row.baseAmount)} ml`;
	}
	if (row.baseUnit === "g") {
		const rounded = Math.round(row.baseAmount * 10) / 10;
		return `${rounded} g`;
	}
	if (Number.isInteger(row.baseAmount) || Math.abs(row.baseAmount - Math.round(row.baseAmount)) < 0.05) {
		return `${Math.round(row.baseAmount)} × ${row.servingUnit}`;
	}
	return `${row.baseAmount.toFixed(1)} ${row.servingUnit}`;
}

export function collectLoggedIngredientUsage(
	plan: DayPlan,
	ingredients: Ingredient[],
	servingRows: IngredientServingRow[] = []
): { macros: Macros; usageByKey: Map<string, { part: MealPart; kcal: number; protein: number; fat: number; carbs: number }> } {
	let macros = emptyMacros();
	const usageByKey = new Map<
		string,
		{ part: MealPart; kcal: number; protein: number; fat: number; carbs: number }
	>();

	for (const slot of plan.slots) {
		if (slot.status !== "logged") continue;
		for (const entry of slot.entries) {
			if (!entry.show) continue;
			for (const part of entry.parts) {
				if (part.quantity <= 0) continue;
				const partMacros = calculatePartMacros(part, ingredients, servingRows);
				if (partMacros) {
					macros = addMacros(macros, partMacros);
				}
				const key = partKey(part);
				const existing = usageByKey.get(key);
				if (existing) {
					existing.part.quantity += part.quantity;
					if (partMacros) {
						existing.kcal += partMacros.kcal;
						existing.protein += partMacros.protein;
						existing.fat += partMacros.fat;
						existing.carbs += partMacros.carbs;
					}
				} else {
					usageByKey.set(key, {
						part: { ...part },
						kcal: partMacros?.kcal ?? 0,
						protein: partMacros?.protein ?? 0,
						fat: partMacros?.fat ?? 0,
						carbs: partMacros?.carbs ?? 0,
					});
				}
			}
		}
	}

	return { macros, usageByKey };
}

export function buildPeriodReport(
	start: string,
	end: string,
	plansByDate: Map<string, DayPlan | null>,
	weights: WeightEntry[],
	ingredients: Ingredient[],
	servingRows: IngredientServingRow[] = [],
	targetPhases: TargetPhase[] = []
): PeriodReport {
	const ingredientAgg = new Map<string, IngredientAggregateRow>();

	let totalEaten = emptyMacros();
	let daysWithFood = 0;
	const days: PeriodDayRow[] = [];

	const sortedDates = listDatesInclusive(start, end);
	let prevWeight: number | null = null;

	for (const date of sortedDates) {
		const plan = plansByDate.get(date) ?? null;
		let eaten = emptyMacros();
		let hasPlan = false;

		if (plan) {
			hasPlan = true;
			const dayTotals = calculateDayTotals(plan, ingredients, servingRows);
			eaten = dayTotals.eaten;
			if (eaten.kcal > 0) {
				daysWithFood++;
			}
			const { usageByKey } = collectLoggedIngredientUsage(plan, ingredients, servingRows);
			for (const { part, kcal, protein, fat, carbs } of usageByKey.values()) {
				const { key, row } = partToIngredientAggregate(
					part,
					{ kcal, protein, fat, carbs },
					ingredients,
					servingRows
				);
				const existing = ingredientAgg.get(key);
				if (existing) {
					existing.baseAmount += row.baseAmount;
					existing.kcal += row.kcal;
					existing.protein += row.protein;
					existing.fat += row.fat;
					existing.carbs += row.carbs;
				} else {
					ingredientAgg.set(key, { ...row });
				}
			}
			totalEaten = addMacros(totalEaten, eaten);
		}

		const weightEntry = weights.find(w => w.date === date);
		const weightKg = weightEntry?.weight_kg ?? null;
		let weightDeltaFromPrevious: number | null = null;
		if (weightKg !== null && prevWeight !== null) {
			weightDeltaFromPrevious = weightKg - prevWeight;
		}
		if (weightKg !== null) {
			prevWeight = weightKg;
		}

		days.push({ date, hasPlan, eaten, weightKg, weightDeltaFromPrevious });
	}

	const weightStartEntry = getWeightOnOrBefore(weights, start);
	const weightEndEntry = getWeightOnOrBefore(weights, end);
	const weightStartKg = weightStartEntry?.weight_kg ?? null;
	const weightEndKg = weightEndEntry?.weight_kg ?? null;
	const weightDeltaKg =
		weightStartKg !== null && weightEndKg !== null ? weightEndKg - weightStartKg : null;

	const dayCount = sortedDates.length;
	const avgDailyKcal = dayCount > 0 && totalEaten.kcal > 0 ? totalEaten.kcal / dayCount : null;

	const ingredientsList: IngredientUsageRow[] = [...ingredientAgg.values()]
		.map(row => {
			const ing = ingredients.find(i => i.ingredient === row.ingredientId);
			return {
				ingredientId: row.ingredientId,
				displayName: ing ? getIngredientDisplayName(ing) : row.ingredientId.replace(/_/g, " "),
				kcal: row.kcal,
				protein: row.protein,
				fat: row.fat,
				carbs: row.carbs,
				quantityLabel: formatAggregateQuantity(row),
			};
		})
		.sort((a, b) => b.kcal - a.kcal);

	const targets = buildPeriodTargetsSummary(start, end, plansByDate, targetPhases);

	return {
		start,
		end,
		days,
		daysWithFood,
		totalEaten,
		avgDailyKcal,
		ingredients: ingredientsList,
		weightStartKg,
		weightEndKg,
		weightStartDate: weightStartEntry?.date ?? null,
		weightEndDate: weightEndEntry?.date ?? null,
		weightDeltaKg,
		weightAvg7Start: get7DayAverageForDate(weights, start),
		weightAvg7End: get7DayAverageForDate(weights, end),
		impliedKcalForDelta: weightDeltaKg !== null ? impliedKcalForWeightChangeKg(weightDeltaKg) : null,
		targets,
	};
}

export { KCAL_PER_KG_BODY_MASS };
