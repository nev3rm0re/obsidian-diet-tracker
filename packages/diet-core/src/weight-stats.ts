import type { WeightEntry } from "./csv";

export function shiftDateString(dateStr: string, deltaDays: number): string {
	const date = new Date(dateStr);
	date.setUTCDate(date.getUTCDate() + deltaDays);
	return date.toISOString().split("T")[0];
}

export function getWeightForDate(entries: WeightEntry[], date: string): WeightEntry | null {
	return entries.find(e => e.date === date) ?? null;
}

export function getLatestWeightKg(entries: WeightEntry[]): number | null {
	if (entries.length === 0) return null;
	return entries[entries.length - 1].weight_kg;
}

export function getWeightDeltaVsPreviousDay(
	entries: WeightEntry[],
	dateStr: string
): { current: number | null; previous: number | null; delta: number | null } {
	const currentEntry = getWeightForDate(entries, dateStr);
	const previousEntry = getWeightForDate(entries, shiftDateString(dateStr, -1));
	const current = currentEntry?.weight_kg ?? null;
	const previous = previousEntry?.weight_kg ?? null;

	if (current === null || previous === null) {
		return { current, previous, delta: null };
	}

	return { current, previous, delta: current - previous };
}

export function getNDayAverageForDate(entries: WeightEntry[], dateStr: string, days: number): number | null {
	const end = new Date(dateStr);
	const start = new Date(dateStr);
	start.setUTCDate(start.getUTCDate() - (days - 1));

	const relevant = entries.filter(entry => {
		const entryDate = new Date(entry.date);
		return entryDate >= start && entryDate <= end;
	});

	if (relevant.length === 0) return null;

	return relevant.reduce((sum, entry) => sum + entry.weight_kg, 0) / relevant.length;
}

export function get7DayAverageForDate(entries: WeightEntry[], dateStr: string): number | null {
	return getNDayAverageForDate(entries, dateStr, 7);
}

export function get14DayAverageForDate(entries: WeightEntry[], dateStr: string): number | null {
	return getNDayAverageForDate(entries, dateStr, 14);
}

export function listDatesInRange(anchorDate: string, days: number): string[] {
	const dates: string[] = [];
	for (let i = days - 1; i >= 0; i--) {
		dates.push(shiftDateString(anchorDate, -i));
	}
	return dates;
}

export function missedWeighInsInRange(
	entries: WeightEntry[],
	anchorDate: string,
	days: number
): string[] {
	const range = listDatesInRange(anchorDate, days);
	return range.filter(date => !getWeightForDate(entries, date));
}
