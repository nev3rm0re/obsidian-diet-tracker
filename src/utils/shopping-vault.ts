import type { App } from "obsidian";
import { ensureVaultParentFolders } from "./vault-files";
import {
	formatShoppingListCSV,
	parseShoppingListCSV,
	type ShoppingListItem,
	formatRestockLogCSV,
	parseRestockLogCSV,
	type RestockEntry,
} from "@diet-tracker/core";

async function saveCsvToVault(app: App, filePath: string, content: string): Promise<void> {
	const file = app.vault.getAbstractFileByPath(filePath);
	if (file) {
		await app.vault.modify(file as any, content);
	} else {
		await ensureVaultParentFolders(app, filePath);
		await app.vault.create(filePath, content);
	}
}

export async function loadShoppingListFromVault(app: App, filePath: string): Promise<ShoppingListItem[]> {
	try {
		const file = app.vault.getAbstractFileByPath(filePath);
		if (!file) return [];
		const content = await app.vault.cachedRead(file as any);
		return parseShoppingListCSV(content);
	} catch {
		return [];
	}
}

export async function saveShoppingListToVault(
	app: App,
	filePath: string,
	items: ShoppingListItem[]
): Promise<void> {
	await saveCsvToVault(app, filePath, formatShoppingListCSV(items));
}

export async function loadRestockLogFromVault(app: App, filePath: string): Promise<RestockEntry[]> {
	try {
		const file = app.vault.getAbstractFileByPath(filePath);
		if (!file) return [];
		const content = await app.vault.cachedRead(file as any);
		return parseRestockLogCSV(content);
	} catch {
		return [];
	}
}

export async function saveRestockLogToVault(
	app: App,
	filePath: string,
	entries: RestockEntry[]
): Promise<void> {
	await saveCsvToVault(app, filePath, formatRestockLogCSV(entries));
}
