import type { WeightEntry } from "./csv";
import { shiftDateString } from "./weight-stats";

/** Inclusive YYYY-MM-DD range (start ≤ end). */
export function listDatesInclusive(start: string, end: string): string[] {
	if (start > end) return [];
	const dates: string[] = [];
	let cur = start;
	while (cur <= end) {
		dates.push(cur);
		cur = shiftDateString(cur, 1);
	}
	return dates;
}

/** Latest weigh-in on or before date (sorted entries). */
export function getWeightOnOrBefore(entries: WeightEntry[], dateStr: string): WeightEntry | null {
	let best: WeightEntry | null = null;
	for (const e of entries) {
		if (e.date <= dateStr && (!best || e.date > best.date)) {
			best = e;
		}
	}
	return best;
}

/** ~7,700 kcal stored per kg body mass change (rule of thumb). */
export const KCAL_PER_KG_BODY_MASS = 7700;

export function impliedKcalForWeightChangeKg(deltaKg: number): number {
	return deltaKg * KCAL_PER_KG_BODY_MASS;
}
