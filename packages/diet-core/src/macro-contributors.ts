import type { Ingredient } from "./ingredients-csv";
import type { PeriodReport } from "./period-report";
import type { PeriodTargetsSummary } from "./period-targets";

export interface PeriodChartPoint {
	date: string;
	kcalEaten: number;
	kcalMin: number | null;
	kcalMax: number | null;
	weightKg: number | null;
}

export interface PeriodChartSeries {
	points: PeriodChartPoint[];
}

export function buildPeriodChartSeries(
	report: PeriodReport,
	targets: PeriodTargetsSummary | null = report.targets
): PeriodChartSeries {
	const dayCount = report.days.length || 1;
	const dailyKcalMin = targets ? targets.weeklyKcalMin / dayCount : null;
	const dailyKcalMax =
		targets && targets.weeklyKcalMax !== null ? targets.weeklyKcalMax / dayCount : dailyKcalMin;

	const points: PeriodChartPoint[] = report.days.map(day => ({
		date: day.date,
		kcalEaten: day.eaten.kcal,
		kcalMin: dailyKcalMin,
		kcalMax: dailyKcalMax,
		weightKg: day.weightKg,
	}));

	return { points };
}

export interface MacroContributor {
	ingredientId: string;
	displayName: string;
	kcal: number;
	sharePercent: number;
}

export interface MacroContributors {
	protein: MacroContributor[];
	carbs: MacroContributor[];
	fat: MacroContributor[];
	fiber: MacroContributor[];
}

function topContributors(
	rows: Array<{ ingredientId: string; displayName: string; kcal: number; protein: number; carbs: number; fat: number; fiber?: number }>,
	field: "protein" | "carbs" | "fat" | "fiber",
	limit = 5
): MacroContributor[] {
	const total = rows.reduce((sum, r) => sum + (field === "fiber" ? (r.fiber ?? 0) : r[field]), 0);
	if (total <= 0) return [];

	return rows
		.map(r => ({
			ingredientId: r.ingredientId,
			displayName: r.displayName,
			kcal: field === "fiber" ? (r.fiber ?? 0) : r[field],
			sharePercent: ((field === "fiber" ? (r.fiber ?? 0) : r[field]) / total) * 100,
		}))
		.filter(r => r.kcal > 0)
		.sort((a, b) => b.kcal - a.kcal)
		.slice(0, limit);
}

export function buildMacroContributors(report: PeriodReport, limit = 5): MacroContributors {
	const rows = report.ingredients.map(i => ({
		ingredientId: i.ingredientId,
		displayName: i.displayName,
		kcal: i.kcal,
		protein: i.protein,
		carbs: i.carbs,
		fat: i.fat,
		fiber: 0,
	}));

	return {
		protein: topContributors(rows, "protein", limit),
		carbs: topContributors(rows, "carbs", limit),
		fat: topContributors(rows, "fat", limit),
		fiber: topContributors(rows, "fiber", limit),
	};
}
