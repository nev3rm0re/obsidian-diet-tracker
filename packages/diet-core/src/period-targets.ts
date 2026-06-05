import type { MacroTarget, MacroTargets } from "./macro-targets";
import { findActivePhase, findActiveTargets, type TargetPhase } from "./targets-csv";
import type { DayPlan, DayType } from "./meals-json";
import { listDatesInclusive } from "./weight-range";
import { isoWeekForDateString } from "./week-review";
import { dateFromDateString } from "./day-plan-vault";

export interface PeriodTargetsSummary {
	phase: string | null;
	restDays: number;
	trainingDays: number;
	daysInRange: number;
	/** Sum of per-day kcal minimums (rest/training aware). */
	weeklyKcalMin: number;
	weeklyKcalMax: number | null;
	avgDailyKcalMin: number;
	avgDailyKcalMax: number | null;
	weeklyProteinMin: number;
	weeklyFatMin: number;
	weeklyCarbsMin: number;
	restTargets: MacroTargets | null;
	trainingTargets: MacroTargets | null;
}

function addMacroMins(
	a: { kcal: number; protein: number; fat: number; carbs: number },
	targets: MacroTargets
) {
	return {
		kcal: a.kcal + targets.kcal.min,
		protein: a.protein + targets.protein.min,
		fat: a.fat + targets.fat.min,
		carbs: a.carbs + targets.carbs.min,
	};
}

function sumMacroMaxes(
	a: { kcal: number | null; protein: number | null; fat: number | null; carbs: number | null },
	targets: MacroTargets
): { kcal: number | null; protein: number | null; fat: number | null; carbs: number | null } {
	const add = (current: number | null, t: MacroTarget): number | null => {
		if (current === null || t.max === null) return null;
		return current + t.max;
	};
	return {
		kcal: add(a.kcal, targets.kcal),
		protein: add(a.protein, targets.protein),
		fat: add(a.fat, targets.fat),
		carbs: add(a.carbs, targets.carbs),
	};
}

export function buildPeriodTargetsSummary(
	start: string,
	end: string,
	plansByDate: Map<string, DayPlan | null>,
	phases: TargetPhase[]
): PeriodTargetsSummary | null {
	if (phases.length === 0) return null;

	const dates = listDatesInclusive(start, end);
	let restDays = 0;
	let trainingDays = 0;
	let mins = { kcal: 0, protein: 0, fat: 0, carbs: 0 };
	let maxes: { kcal: number | null; protein: number | null; fat: number | null; carbs: number | null } = {
		kcal: 0,
		protein: 0,
		fat: 0,
		carbs: 0,
	};
	let restTargets: MacroTargets | null = null;
	let trainingTargets: MacroTargets | null = null;
	let anyTarget = false;

	for (const date of dates) {
		const plan = plansByDate.get(date);
		const dayType: DayType = plan?.dayType ?? "rest";
		if (dayType === "training") trainingDays++;
		else restDays++;

		const targets = findActiveTargets(phases, date, dayType);
		if (!targets) continue;

		anyTarget = true;
		mins = addMacroMins(mins, targets);
		maxes = sumMacroMaxes(maxes, targets);
		if (dayType === "rest") restTargets = targets;
		else trainingTargets = targets;
	}

	if (!anyTarget) return null;

	const mid = dates[Math.floor(dates.length / 2)] ?? start;
	const phase = findActivePhase(phases, mid);

	return {
		phase,
		restDays,
		trainingDays,
		daysInRange: dates.length,
		weeklyKcalMin: mins.kcal,
		weeklyKcalMax: maxes.kcal,
		avgDailyKcalMin: dates.length ? mins.kcal / dates.length : 0,
		avgDailyKcalMax: maxes.kcal !== null && dates.length ? maxes.kcal / dates.length : null,
		weeklyProteinMin: mins.protein,
		weeklyFatMin: mins.fat,
		weeklyCarbsMin: mins.carbs,
		restTargets,
		trainingTargets,
	};
}

export function formatMacroTarget(target: MacroTarget, unit: string): string {
	if (target.max === null) {
		return `${target.min}+${unit}`;
	}
	if (target.min === target.max) {
		return `${target.min}${unit}`;
	}
	return `${target.min}–${target.max}${unit}`;
}

export function formatPeriodRangeLabel(start: string, end: string): string {
	const s = dateFromDateString(start);
	const e = dateFromDateString(end);
	const iso = isoWeekForDateString(start);
	const monthFmt = new Intl.DateTimeFormat(undefined, { month: "short" });
	const sameMonth = s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear();
	const sameYear = s.getFullYear() === e.getFullYear();

	let dates: string;
	if (start === end) {
		dates = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(s);
	} else if (sameMonth) {
		dates = `${s.getDate()}–${e.getDate()} ${monthFmt.format(s)} ${s.getFullYear()}`;
	} else if (sameYear) {
		dates = `${s.getDate()} ${monthFmt.format(s)} – ${e.getDate()} ${monthFmt.format(e)} ${s.getFullYear()}`;
	} else {
		dates = `${start} – ${end}`;
	}

	return `W${String(iso.isoWeek).padStart(2, "0")} · ${dates}`;
}

export function formatTargetsDayMix(summary: PeriodTargetsSummary): string {
	const parts: string[] = [];
	if (summary.restDays) parts.push(`${summary.restDays} rest`);
	if (summary.trainingDays) parts.push(`${summary.trainingDays} training`);
	return parts.join(" · ");
}
