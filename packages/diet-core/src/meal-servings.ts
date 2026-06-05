import type { SlotEntry } from "./meals-json";

export function parseServingsValue(raw: string): number | null {
	const n = parseFloat(raw.trim().replace(",", "."));
	if (!Number.isFinite(n) || n <= 0 || n > 999) return null;
	return n;
}

export function getEntryServings(entry: SlotEntry): number {
	return entry.servings ?? 1;
}

/** Update meal count; part quantities stay per single serving. */
export function setEntryServings(entry: SlotEntry, newServings: number): void {
	entry.servings = newServings;
}
