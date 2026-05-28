import type { App } from "obsidian";
import { formatWeightCSV, parseWeightCSV, type WeightEntry } from "./csv";

async function ensureDirectoryExists(app: App, filePath: string) {
	const parts = filePath.split("/");
	parts.pop();
	if (parts.length === 0) return;

	let currentPath = "";
	for (const part of parts) {
		currentPath = currentPath ? `${currentPath}/${part}` : part;
		const folder = app.vault.getAbstractFileByPath(currentPath);
		if (!folder) {
			await app.vault.createFolder(currentPath);
		}
	}
}

export async function loadWeightEntries(app: App, filePath: string): Promise<WeightEntry[]> {
	try {
		const file = app.vault.getAbstractFileByPath(filePath);
		if (file) {
			const content = await app.vault.cachedRead(file as any);
			return parseWeightCSV(content);
		}
	} catch {
		// ignore missing or unreadable file
	}
	return [];
}

export async function upsertWeightEntry(
	app: App,
	filePath: string,
	entry: WeightEntry
): Promise<WeightEntry[]> {
	const entries = await loadWeightEntries(app, filePath);
	const existingIndex = entries.findIndex(e => e.date === entry.date);
	if (existingIndex >= 0) {
		entries[existingIndex] = entry;
	} else {
		entries.push(entry);
		entries.sort((a, b) => a.date.localeCompare(b.date));
	}

	const csvContent = formatWeightCSV(entries);
	const file = app.vault.getAbstractFileByPath(filePath);
	if (file) {
		await app.vault.modify(file as any, csvContent);
	} else {
		await ensureDirectoryExists(app, filePath);
		await app.vault.create(filePath, csvContent);
	}

	return entries;
}

export function getWeightForDate(entries: WeightEntry[], date: string): WeightEntry | null {
	return entries.find(e => e.date === date) ?? null;
}

export function getLatestWeightKg(entries: WeightEntry[]): number | null {
	if (entries.length === 0) return null;
	return entries[entries.length - 1].weight_kg;
}

export function shiftDateString(dateStr: string, deltaDays: number): string {
	const date = new Date(dateStr);
	date.setUTCDate(date.getUTCDate() + deltaDays);
	return date.toISOString().split("T")[0];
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
