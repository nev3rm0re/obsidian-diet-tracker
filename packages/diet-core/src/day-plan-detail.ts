import type { Ingredient } from "./ingredients-csv";
import type { IngredientServingRow } from "./ingredient-servings-csv";
import type { DayPlan } from "./meals-json";
import type { MacroTargets } from "./macro-targets";
import type { TargetPhase } from "./targets-csv";
import { findActivePhaseRow, findActiveTargets } from "./targets-csv";
import {
	calculateDayTotals,
	calculateEntryMacros,
	calculateSlotMacros,
	formatMacros,
	type Macros,
} from "./macro-calculator";
import type { SpineStatus } from "./daily-spine";

export function formatTargetsBand(targets: MacroTargets): Record<string, string> {
	return {
		kcal: `${targets.kcal.min}${targets.kcal.max ? `-${targets.kcal.max}` : "+"}`,
		protein: `${targets.protein.min}-${targets.protein.max}g`,
		fat: `${targets.fat.min}-${targets.fat.max}g`,
		carbs: `${targets.carbs.min}${targets.carbs.max ? `-${targets.carbs.max}` : "+"}g`,
		fiber: `${targets.fiber.min}-${targets.fiber.max}g`,
	};
}

export function macrosToNumbers(macros: Macros): Macros {
	return {
		kcal: Math.round(macros.kcal),
		protein: Math.round(macros.protein * 10) / 10,
		fat: Math.round(macros.fat * 10) / 10,
		carbs: Math.round(macros.carbs * 10) / 10,
		fiber: Math.round(macros.fiber * 10) / 10,
		alcohol_g: Math.round(macros.alcohol_g * 10) / 10,
	};
}

export function computeMacroGap(eaten: Macros, targets: MacroTargets) {
	return {
		kcal: {
			vsMin: Math.round(eaten.kcal - targets.kcal.min),
			vsMax: targets.kcal.max != null ? Math.round(eaten.kcal - targets.kcal.max) : null,
		},
		protein: {
			vsMin: Math.round((eaten.protein - targets.protein.min) * 10) / 10,
			vsMax:
				targets.protein.max != null
					? Math.round((eaten.protein - targets.protein.max) * 10) / 10
					: null,
		},
		fat: {
			vsMin: Math.round((eaten.fat - targets.fat.min) * 10) / 10,
			vsMax:
				targets.fat.max != null ? Math.round((eaten.fat - targets.fat.max) * 10) / 10 : null,
		},
		carbs: {
			vsMin: Math.round((eaten.carbs - targets.carbs.min) * 10) / 10,
			vsMax:
				targets.carbs.max != null
					? Math.round((eaten.carbs - targets.carbs.max) * 10) / 10
					: null,
		},
		fiber: {
			vsMin: Math.round((eaten.fiber - targets.fiber.min) * 10) / 10,
			vsMax:
				targets.fiber.max != null
					? Math.round((eaten.fiber - targets.fiber.max) * 10) / 10
					: null,
		},
	};
}

export function buildDayPlanDetail(
	plan: DayPlan,
	ingredients: Ingredient[],
	phases: TargetPhase[],
	servingRows: IngredientServingRow[] = []
) {
	const { eaten, projected } = calculateDayTotals(plan, ingredients, servingRows);
	const activePhase = findActivePhaseRow(phases, plan.date);
	const targets = activePhase ? findActiveTargets(phases, plan.date, plan.dayType) : null;

	return {
		date: plan.date,
		dayType: plan.dayType,
		phase: activePhase?.phase ?? null,
		isTrainingDay: plan.dayType === "training",
		activeTargets: targets ? formatTargetsBand(targets) : null,
		slots: plan.slots.map(slot => ({
			...slot,
			entries: slot.entries.map(e => ({
				...e,
				parts: e.parts.map(p => ({
					...p,
					remaining: p.quantity,
					plannedTotal: p.plannedTotal ?? p.quantity,
				})),
				macros: macrosToNumbers(calculateEntryMacros(e, ingredients, servingRows)),
			})),
			macros: macrosToNumbers(calculateSlotMacros(slot, ingredients, true, servingRows)),
		})),
		totals: {
			eaten: formatMacros(eaten),
			eatenNumbers: macrosToNumbers(eaten),
			projected: formatMacros(projected),
			projectedNumbers: macrosToNumbers(projected),
			targets: targets ? formatTargetsBand(targets) : null,
			gap: targets ? computeMacroGap(eaten, targets) : null,
		},
	};
}

export function buildDayPlanDetailWithSpine(
	plan: DayPlan,
	ingredients: Ingredient[],
	phases: TargetPhase[],
	spineStatus: SpineStatus,
	servingRows: IngredientServingRow[] = []
) {
	return {
		...buildDayPlanDetail(plan, ingredients, phases, servingRows),
		spineStatus,
	};
}
