import * as fs from "fs/promises";
import * as path from "path";

import type { DayPlan, Ingredient, TargetPhase, WeightEntry } from "./types.js";
import { parseDayPlan } from "./parsers.js";
import { findActivePhase, findActiveTargets } from "./parsers.js";
import {
	calculateDayTotals,
	calculateEntryMacros,
	calculateSlotMacros,
	emptyMacros,
	formatMacros
} from "./calculator.js";
import {
	buildDayPlanDetailWithSpine,
	formatTargetsBand,
	macrosToNumbers,
	computeMacroGap
} from "./day-plan-detail.js";
import {
	type DailySpineConfig,
	DEFAULT_DAILY_SPINE,
	computeSpineStatus,
	formatSpineContentSummary,
	formatSpineTimeRule,
	spineBreakfastTemplate
} from "./spine.js";
import {
	get14DayAverageForDate,
	get7DayAverageForDate,
	getWeightDeltaVsPreviousDay,
	getWeightForDate,
	listDatesInRange,
	missedWeighInsInRange
} from "./weights.js";

export interface CoachContextOptions {
	anchorDate: string;
	historyDays?: number;
	vaultPath: string;
	pluginDataPath?: string;
	mealsBasePath: string;
	readFile: (relativePath: string) => Promise<string | null>;
	loadIngredients: () => Promise<Ingredient[]>;
	loadTargetPhases: () => Promise<TargetPhase[]>;
	loadWeights: () => Promise<WeightEntry[]>;
}

function clampHistoryDays(days: number): number {
	return Math.min(14, Math.max(1, Math.floor(days)));
}

export async function loadDailySpine(
	vaultPath: string,
	pluginDataPath?: string
): Promise<DailySpineConfig> {
	const dataPath = pluginDataPath
		?? path.join(vaultPath, ".obsidian/plugins/obsidian-diet-tracker/data.json");

	try {
		const raw = await fs.readFile(dataPath, "utf-8");
		const parsed = JSON.parse(raw) as { dailySpine?: DailySpineConfig };
		if (parsed.dailySpine?.items?.length) {
			return parsed.dailySpine;
		}
	} catch {
		// fall through to default
	}

	return DEFAULT_DAILY_SPINE;
}

function formatSpineForContext(spine: DailySpineConfig) {
	return {
		items: spine.items.map(item => ({
			slotName: item.slotName,
			timeRule: formatSpineTimeRule(item.time),
			contentSummary: formatSpineContentSummary(item.content)
		})),
		breakfastTemplate: spineBreakfastTemplate(spine)
	};
}

function summarizeSlotEntries(slot: DayPlan["slots"][0], ingredients: Ingredient[]) {
	return slot.entries
		.filter(e => e.show)
		.map(e => ({
			name: e.name,
			type: e.type,
			templateId: e.templateId,
			macros: macrosToNumbers(calculateEntryMacros(e, ingredients))
		}));
}

function buildDietDaySummary(
	plan: DayPlan | null,
	date: string,
	ingredients: Ingredient[],
	phases: TargetPhase[]
) {
	if (!plan) {
		return {
			date,
			dayType: null as string | null,
			hasPlan: false,
			totals: null,
			logged: [] as ReturnType<typeof summarizeLoggedSlots>,
			planned: [] as ReturnType<typeof summarizePlannedSlots>
		};
	}

	const { eaten, projected } = calculateDayTotals(plan, ingredients);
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
			gap: targets ? computeMacroGap(eaten, targets) : null
		},
		logged: summarizeLoggedSlots(plan, ingredients),
		planned: summarizePlannedSlots(plan, ingredients)
	};
}

function summarizeLoggedSlots(plan: DayPlan, ingredients: Ingredient[]) {
	return plan.slots
		.filter(slot => slot.status === "logged")
		.map(slot => ({
			slotName: slot.name,
			loggedAt: slot.loggedAt ?? null,
			entries: summarizeSlotEntries(slot, ingredients),
			macros: macrosToNumbers(calculateSlotMacros(slot, ingredients))
		}));
}

function summarizePlannedSlots(plan: DayPlan, ingredients: Ingredient[]) {
	return plan.slots
		.filter(slot => slot.status === "planned")
		.map(slot => ({
			slotName: slot.name,
			plannedTime: slot.plannedTime ?? null,
			entries: summarizeSlotEntries(slot, ingredients),
			macros: macrosToNumbers(calculateSlotMacros(slot, ingredients))
		}));
}

function buildTargetsBlock(phases: TargetPhase[], anchorDate: string) {
	const activePhase = findActivePhase(phases, anchorDate);
	const restTargets = findActiveTargets(phases, anchorDate, "rest");
	const trainingTargets = findActiveTargets(phases, anchorDate, "training");

	return {
		date: anchorDate,
		phase: activePhase?.phase ?? null,
		startDate: activePhase?.startDate ?? null,
		endDate: activePhase?.endDate ?? null,
		restDay: restTargets,
		trainingDay: trainingTargets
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
		missedWeighIns: missedWeighInsInRange(weights, anchorDate, historyDays)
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

	const [ingredients, phases, weights, spine] = await Promise.all([
		options.loadIngredients(),
		options.loadTargetPhases(),
		options.loadWeights(),
		loadDailySpine(options.vaultPath, options.pluginDataPath)
	]);

	const dates = listDatesInRange(anchorDate, historyDays);
	const plans = await Promise.all(
		dates.map(date => loadPlanForDate(options.mealsBasePath, date, options.readFile))
	);

	const dietHistory = dates.map((date, index) =>
		buildDietDaySummary(plans[index], date, ingredients, phases)
	);

	const todayPlan = plans[plans.length - 1];
	const plannedSlotNames = todayPlan
		? todayPlan.slots.filter(s => s.status === "planned").map(s => s.name)
		: [];
	const spineStatus = computeSpineStatus(spine, plannedSlotNames);

	const today = todayPlan
		? buildDayPlanDetailWithSpine(todayPlan, ingredients, phases, spineStatus)
		: {
			date: anchorDate,
			dayType: "rest" as const,
			phase: findActivePhase(phases, anchorDate)?.phase ?? null,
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
				gap: null
			}
		};

	return {
		anchorDate,
		generatedAt: new Date().toISOString(),
		targets: buildTargetsBlock(phases, anchorDate),
		weight: buildWeightBlock(weights, anchorDate, historyDays),
		dietHistory,
		today,
		spine: formatSpineForContext(spine)
	};
}
