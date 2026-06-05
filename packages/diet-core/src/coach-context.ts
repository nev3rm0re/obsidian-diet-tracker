import type { Ingredient } from "./ingredients-csv";
import type { IngredientServingRow } from "./ingredient-servings-csv";
import type { DayPlan } from "./meals-json";
import { parseDayPlan } from "./meals-json";
import type { TargetPhase } from "./targets-csv";
import { findActivePhaseRow, findActiveTargets } from "./targets-csv";
import type { WeightEntry } from "./csv";
import {
	calculateDayTotals,
	calculateEntryMacros,
	calculateSlotMacros,
	emptyMacros,
	formatMacros,
} from "./macro-calculator";
import {
	buildDayPlanDetailWithSpine,
	formatTargetsBand,
	macrosToNumbers,
	computeMacroGap,
} from "./day-plan-detail";
import {
	type DailySpineConfig,
	DEFAULT_DAILY_SPINE,
	computeSpineStatus,
	formatSpineContentSummary,
	formatSpineTimeRule,
	spineBreakfastTemplate,
} from "./daily-spine";
import {
	get14DayAverageForDate,
	get7DayAverageForDate,
	getWeightDeltaVsPreviousDay,
	getWeightForDate,
	listDatesInRange,
	missedWeighInsInRange,
} from "./weight-stats";

export interface CoachContextOptions {
	anchorDate: string;
	historyDays?: number;
	mealsBasePath: string;
	readFile: (relativePath: string) => Promise<string | null>;
	loadIngredients: () => Promise<Ingredient[]>;
	loadIngredientServings: () => Promise<IngredientServingRow[]>;
	loadTargetPhases: () => Promise<TargetPhase[]>;
	loadWeights: () => Promise<WeightEntry[]>;
	loadDailySpine?: () => Promise<DailySpineConfig>;
}

function clampHistoryDays(days: number): number {
	return Math.min(14, Math.max(1, Math.floor(days)));
}

function formatSpineForContext(spine: DailySpineConfig) {
	return {
		items: spine.items.map(item => ({
			slotName: item.slotName,
			timeRule: formatSpineTimeRule(item.time),
			contentSummary: formatSpineContentSummary(item.content),
		})),
		breakfastTemplate: spineBreakfastTemplate(spine),
	};
}

function summarizeSlotEntries(
	slot: DayPlan["slots"][0],
	ingredients: Ingredient[],
	servingRows: IngredientServingRow[]
) {
	return slot.entries
		.filter(e => e.show)
		.map(e => ({
			name: e.name,
			type: e.type,
			templateId: e.templateId,
			macros: macrosToNumbers(calculateEntryMacros(e, ingredients, servingRows)),
		}));
}

function buildDietDaySummary(
	plan: DayPlan | null,
	date: string,
	ingredients: Ingredient[],
	phases: TargetPhase[],
	servingRows: IngredientServingRow[]
) {
	if (!plan) {
		return {
			date,
			dayType: null as string | null,
			hasPlan: false,
			totals: null,
			logged: [] as ReturnType<typeof summarizeLoggedSlots>,
			planned: [] as ReturnType<typeof summarizePlannedSlots>,
		};
	}

	const { eaten, projected } = calculateDayTotals(plan, ingredients, servingRows);
	const targets = findActiveTargets(phases, date, plan.dayType);

	return {
		date: plan.date,
		dayType: plan.dayType,
		hasPlan: true,
		totals: {
			eaten: formatMacros(eaten),
			eatenNumbers: macrosToNumbers(eaten),
			projected: formatMacros(projected),
			projectedNumbers: macrosToNumbers(projected),
			targets: targets ? formatTargetsBand(targets) : null,
			gap: targets ? computeMacroGap(eaten, targets) : null,
		},
		logged: summarizeLoggedSlots(plan, ingredients, servingRows),
		planned: summarizePlannedSlots(plan, ingredients, servingRows),
	};
}

function summarizeLoggedSlots(
	plan: DayPlan,
	ingredients: Ingredient[],
	servingRows: IngredientServingRow[]
) {
	return plan.slots
		.filter(slot => slot.status === "logged")
		.map(slot => ({
			slotName: slot.name,
			loggedAt: slot.loggedAt ?? null,
			entries: summarizeSlotEntries(slot, ingredients, servingRows),
			macros: macrosToNumbers(calculateSlotMacros(slot, ingredients, true, servingRows)),
		}));
}

function summarizePlannedSlots(
	plan: DayPlan,
	ingredients: Ingredient[],
	servingRows: IngredientServingRow[]
) {
	return plan.slots
		.filter(slot => slot.status === "planned")
		.map(slot => ({
			slotName: slot.name,
			plannedTime: slot.plannedTime ?? null,
			entries: summarizeSlotEntries(slot, ingredients, servingRows),
			macros: macrosToNumbers(calculateSlotMacros(slot, ingredients, true, servingRows)),
		}));
}

function buildTargetsBlock(phases: TargetPhase[], anchorDate: string) {
	const activePhase = findActivePhaseRow(phases, anchorDate);
	const restTargets = findActiveTargets(phases, anchorDate, "rest");
	const trainingTargets = findActiveTargets(phases, anchorDate, "training");

	return {
		date: anchorDate,
		phase: activePhase?.phase ?? null,
		startDate: activePhase?.startDate ?? null,
		endDate: activePhase?.endDate ?? null,
		restDay: restTargets,
		trainingDay: trainingTargets,
	};
}

function buildWeightBlock(weights: WeightEntry[], anchorDate: string, historyDays: number) {
	const rangeDates = listDatesInRange(anchorDate, historyDays);
	const entries = rangeDates
		.map(date => getWeightForDate(weights, date))
		.filter((e): e is WeightEntry => e !== null);

	const latest = getWeightForDate(weights, anchorDate);
	const { delta: deltaVsYesterday } = getWeightDeltaVsPreviousDay(weights, anchorDate);
	const avg7d = get7DayAverageForDate(weights, anchorDate);
	const avg14d = get14DayAverageForDate(weights, anchorDate);

	return {
		entries,
		latest: latest
			? { date: latest.date, weight_kg: latest.weight_kg, time: latest.time, notes: latest.notes }
			: null,
		deltaVsYesterday: deltaVsYesterday != null ? Math.round(deltaVsYesterday * 100) / 100 : null,
		avg7d: avg7d != null ? Math.round(avg7d * 100) / 100 : null,
		avg14d: avg14d != null ? Math.round(avg14d * 100) / 100 : null,
		missedWeighIns: missedWeighInsInRange(weights, anchorDate, historyDays),
	};
}

async function loadPlanForDate(
	mealsBasePath: string,
	date: string,
	readFile: (relativePath: string) => Promise<string | null>
): Promise<DayPlan | null> {
	const content = await readFile(`${mealsBasePath}/${date}.json`);
	if (!content) return null;
	return parseDayPlan(content);
}

export async function buildCoachContext(options: CoachContextOptions) {
	const historyDays = clampHistoryDays(options.historyDays ?? 7);
	const anchorDate = options.anchorDate;

	const [ingredients, servingRows, phases, weights, spine] = await Promise.all([
		options.loadIngredients(),
		options.loadIngredientServings(),
		options.loadTargetPhases(),
		options.loadWeights(),
		options.loadDailySpine?.() ?? Promise.resolve(DEFAULT_DAILY_SPINE),
	]);

	const dates = listDatesInRange(anchorDate, historyDays);
	const plans = await Promise.all(
		dates.map(date => loadPlanForDate(options.mealsBasePath, date, options.readFile))
	);

	const dietHistory = dates.map((date, index) =>
		buildDietDaySummary(plans[index], date, ingredients, phases, servingRows)
	);

	const todayPlan = plans[plans.length - 1];
	const plannedSlotNames = todayPlan
		? todayPlan.slots.filter(s => s.status === "planned").map(s => s.name)
		: [];
	const spineStatus = computeSpineStatus(spine, plannedSlotNames);

	const today = todayPlan
		? buildDayPlanDetailWithSpine(todayPlan, ingredients, phases, spineStatus, servingRows)
		: {
				date: anchorDate,
				dayType: "rest" as const,
				phase: findActivePhaseRow(phases, anchorDate)?.phase ?? null,
				isTrainingDay: false,
				activeTargets: null,
				message: "No meal plan for this date",
				slots: [],
				spineStatus,
				totals: {
					eaten: formatMacros(emptyMacros()),
					eatenNumbers: macrosToNumbers(emptyMacros()),
					projected: formatMacros(emptyMacros()),
					projectedNumbers: macrosToNumbers(emptyMacros()),
					targets: null,
					gap: null,
				},
			};

	return {
		anchorDate,
		generatedAt: new Date().toISOString(),
		targets: buildTargetsBlock(phases, anchorDate),
		weight: buildWeightBlock(weights, anchorDate, historyDays),
		dietHistory,
		today,
		spine: formatSpineForContext(spine),
	};
}

export { DEFAULT_DAILY_SPINE };
