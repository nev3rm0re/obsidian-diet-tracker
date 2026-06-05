import type { App } from "obsidian";
import { ensureVaultParentFolders } from "./vault-files";
import {
	formatInventoryLotsCSV,
	parseInventoryLotsCSV,
	type InventoryLot,
} from "@diet-tracker/core";

export async function loadInventoryLotsFromVault(app: App, filePath: string): Promise<InventoryLot[]> {
	try {
		const file = app.vault.getAbstractFileByPath(filePath);
		if (!file) return [];
		const content = await app.vault.cachedRead(file as any);
		return parseInventoryLotsCSV(content);
	} catch {
		return [];
	}
}

export async function saveInventoryLotsToVault(
	app: App,
	filePath: string,
	lots: InventoryLot[]
): Promise<void> {
	const csvContent = formatInventoryLotsCSV(lots);
	const file = app.vault.getAbstractFileByPath(filePath);
	if (file) {
		await app.vault.modify(file as any, csvContent);
	} else {
		await ensureVaultParentFolders(app, filePath);
		await app.vault.create(filePath, csvContent);
	}
}

export async function appendInventoryLot(
	app: App,
	filePath: string,
	lot: InventoryLot
): Promise<InventoryLot[]> {
	const lots = await loadInventoryLotsFromVault(app, filePath);
	lots.push(lot);
	await saveInventoryLotsToVault(app, filePath, lots);
	return lots;
}

export async function updateInventoryLotById(
	app: App,
	filePath: string,
	lotId: string,
	patch: Partial<InventoryLot>
): Promise<boolean> {
	const lots = await loadInventoryLotsFromVault(app, filePath);
	const index = lots.findIndex(l => l.id === lotId);
	if (index < 0) return false;
	lots[index] = { ...lots[index], ...patch };
	await saveInventoryLotsToVault(app, filePath, lots);
	return true;
}
