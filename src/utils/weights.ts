import type { App } from "obsidian";
import {
	formatWeightCSV,
	parseWeightCSV,
	type WeightEntry,
	getLatestWeightKg,
	getWeightForDate,
	getWeightDeltaVsPreviousDay,
	get7DayAverageForDate,
	get14DayAverageForDate,
} from "@diet-tracker/core";

export {
	getLatestWeightKg,
	getWeightForDate,
	getWeightDeltaVsPreviousDay,
	get7DayAverageForDate,
	get14DayAverageForDate,
};
export type { WeightEntry };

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
