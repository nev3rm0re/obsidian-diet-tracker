import { TFile, type App } from "obsidian";
import {
	createAdHocLogSlot,
	createEmptyDayPlan,
	formatDayPlan,
	getDayPlanFilePath,
	migrateDayPlan,
	parseDayPlan,
	type DayPlan,
	type MealPart,
	type SlotEntry,
} from "@diet-tracker/core";
import { ensureVaultParentFolders } from "./vault-files";

export async function loadDayPlanFromVault(
	app: App,
	mealsBasePath: string,
	dateStr: string
): Promise<DayPlan | null> {
	const path = getDayPlanFilePath(mealsBasePath, dateStr);
	const file = app.vault.getAbstractFileByPath(path);
	if (!(file instanceof TFile)) return null;
	const parsed = parseDayPlan(await app.vault.cachedRead(file));
	return parsed ? migrateDayPlan(parsed) : null;
}

export async function saveDayPlanToVault(
	app: App,
	mealsBasePath: string,
	dateStr: string,
	plan: DayPlan
): Promise<void> {
	const path = getDayPlanFilePath(mealsBasePath, dateStr);
	const content = formatDayPlan(plan);
	const file = app.vault.getAbstractFileByPath(path);
	if (file instanceof TFile) {
		await app.vault.modify(file, content);
	} else {
		await ensureVaultParentFolders(app, path);
		await app.vault.create(path, content);
	}
}

/**
 * Append a standalone logged slot to a day plan file (creating it if missing).
 * Used by inventory reconciliation to record consumed-but-unlogged items on a chosen day.
 */
export async function appendLoggedSlotToDay(
	app: App,
	mealsBasePath: string,
	dateStr: string,
	slotName: string,
	loggedAt: string,
	entry: Pick<SlotEntry, "type" | "name" | "templateId">,
	consumed: MealPart[]
): Promise<void> {
	const plan = (await loadDayPlanFromVault(app, mealsBasePath, dateStr)) ?? createEmptyDayPlan(dateStr);
	plan.slots.push(createAdHocLogSlot(slotName, loggedAt, entry, consumed));
	await saveDayPlanToVault(app, mealsBasePath, dateStr, plan);
}
