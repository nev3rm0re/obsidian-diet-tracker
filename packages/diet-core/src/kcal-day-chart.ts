import type { MacroTarget } from "./macro-targets";

export interface KcalDayChartModel {
	eatenKcal: number;
	plannedKcal: number;
	targetMin: number;
	targetMax: number | null;
	/** Bar scale upper bound (kcal). */
	scaleMax: number;
}

export function buildKcalDayChartModel(
	eatenKcal: number,
	plannedKcal: number,
	target: MacroTarget
): KcalDayChartModel {
	const targetMin = target.min;
	const targetMax = target.max;
	const committed = eatenKcal + plannedKcal;
	const scaleMax = Math.max(targetMax ?? targetMin, targetMin, committed, 1);

	return {
		eatenKcal: Math.max(0, eatenKcal),
		plannedKcal: Math.max(0, plannedKcal),
		targetMin,
		targetMax,
		scaleMax,
	};
}

export function kcalToChartPercent(kcal: number, scaleMax: number): number {
	if (scaleMax <= 0) return 0;
	return Math.min(100, Math.max(0, (kcal / scaleMax) * 100));
}
