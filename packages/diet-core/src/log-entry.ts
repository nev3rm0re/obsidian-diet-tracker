import { dietDayTimelineMinutes, parseLoggedTimeToMinutes } from "./diet-day";
import type { DayPlan, MealPart, MealSlot, SlotEntry } from "./meals-json";
import {
	createMealSlot,
	createSlotEntry,
	entryHasRemaining,
	generateId,
	normalizePart
} from "./meals-json";
import type { Ingredient } from "./ingredients-csv";
import type { IngredientServingRow } from "./ingredient-servings-csv";
import { deductFromLotsFEFO } from "./inventory-resolver";
import type { InventoryLot } from "./inventory-lots-csv";

export const LOG_MERGE_WINDOW_MINUTES = 30;

export function parseTimeToMinutes(time: string): number {
	return parseLoggedTimeToMinutes(time) ?? -1;
}

export function findMergeTargetLogSlot(
	slots: MealSlot[],
	logTime: string,
	planSlotName: string,
	rolloverMinutes: number | null = null
): MealSlot | null {
	const logMinutes = parseLoggedTimeToMinutes(logTime);
	if (logMinutes === null) return null;

	const logTimeline = dietDayTimelineMinutes(logMinutes, rolloverMinutes);

	let best: MealSlot | null = null;
	let bestDiff = Infinity;

	for (const slot of slots) {
		if (slot.status !== "logged" || !slot.loggedAt) continue;
		if (slot.name !== planSlotName) continue;
		const slotMinutes = parseLoggedTimeToMinutes(slot.loggedAt);
		if (slotMinutes === null) continue;
		const slotTimeline = dietDayTimelineMinutes(slotMinutes, rolloverMinutes);
		const diff = logTimeline - slotTimeline;
		if (diff >= 0 && diff <= LOG_MERGE_WINDOW_MINUTES && diff < bestDiff) {
			best = slot;
			bestDiff = diff;
		}
	}

	return best;
}

function cloneParts(parts: MealPart[]): MealPart[] {
	return parts.map(p => ({ ...p }));
}

function mergePartsIntoEntry(target: SlotEntry, consumed: MealPart[]): void {
	for (const part of consumed) {
		const existing = target.parts.find(
			p => p.ingredient === part.ingredient && p.unit === part.unit
		);
		if (existing) {
			existing.quantity += part.quantity;
			existing.plannedTotal = (existing.plannedTotal ?? existing.quantity);
		} else {
			target.parts.push({ ...part });
		}
	}
}

export function appendConsumedToLogSlot(logSlot: MealSlot, sourceEntry: SlotEntry, consumed: MealPart[]): void {
	const matching = logSlot.entries.find(
		e => e.name === sourceEntry.name && e.type === sourceEntry.type
	);

	if (matching) {
		mergePartsIntoEntry(matching, consumed);
	} else {
		logSlot.entries.push(
			createSlotEntry(sourceEntry.type, sourceEntry.name, cloneParts(consumed), sourceEntry.templateId)
		);
	}
}

export function createAdHocLogSlot(
	slotName: string,
	loggedAt: string,
	sourceEntry: Pick<SlotEntry, "type" | "name" | "templateId">,
	consumed: MealPart[]
): MealSlot {
	return {
		id: generateId(),
		name: slotName,
		status: "logged",
		loggedAt,
		entries: [
			createSlotEntry(
				sourceEntry.type,
				sourceEntry.name,
				cloneParts(consumed),
				sourceEntry.templateId
			)
		]
	};
}

export interface LogEntryRequest {
	plan: DayPlan;
	planSlotId: string;
	entryId: string;
	partIndex?: number;
	logQuantity?: number;
	loggedAt: string;
	updateInventory: boolean;
	ingredients: Ingredient[];
	inventoryLots: InventoryLot[];
	servingRows?: IngredientServingRow[];
	/** When set, post-midnight times merge/sort on the diet-day timeline. */
	dayRolloverMinutes?: number | null;
	/**
	 * Deduct these parts from inventory instead of the eaten amount. Used when a whole
	 * batch was cooked (all ingredients leave stock) but only part of it is eaten now.
	 */
	inventoryDeductParts?: MealPart[];
}

export interface LogEntryResult {
	plan: DayPlan;
	inventoryLots: InventoryLot[];
	warnings: string[];
	logged: boolean;
}

export function applyLogEntry(request: LogEntryRequest): LogEntryResult {
	const plan = JSON.parse(JSON.stringify(request.plan)) as DayPlan;
	let inventoryLots = request.inventoryLots.map(l => ({ ...l }));
	const warnings: string[] = [];

	const planSlot = plan.slots.find(s => s.id === request.planSlotId && s.status === "planned");
	if (!planSlot) {
		warnings.push("Meal time not found");
		return { plan, inventoryLots, warnings, logged: false };
	}

	const entryIndex = planSlot.entries.findIndex(e => e.id === request.entryId);
	if (entryIndex === -1) {
		warnings.push("Entry not found");
		return { plan, inventoryLots, warnings, logged: false };
	}

	const entry = planSlot.entries[entryIndex];
	const consumed: MealPart[] = [];

	if (entry.type === "ingredient") {
		const part = entry.parts[0];
		if (!part || part.quantity <= 0) {
			warnings.push("Nothing left to log for this item");
			return { plan, inventoryLots, warnings, logged: false };
		}
		const qty = Math.min(request.logQuantity ?? part.quantity, part.quantity);
		consumed.push({ ingredient: part.ingredient, quantity: qty, unit: part.unit });
		part.quantity -= qty;
	} else if (request.partIndex !== undefined) {
		const part = entry.parts[request.partIndex];
		if (!part || part.quantity <= 0) {
			warnings.push("Nothing left to log for this item");
			return { plan, inventoryLots, warnings, logged: false };
		}
		const qty = Math.min(request.logQuantity ?? part.quantity, part.quantity);
		consumed.push({ ingredient: part.ingredient, quantity: qty, unit: part.unit });
		part.quantity -= qty;
	} else {
		for (const part of entry.parts) {
			if (part.quantity <= 0) continue;
			consumed.push({ ingredient: part.ingredient, quantity: part.quantity, unit: part.unit });
			part.quantity = 0;
		}
		if (consumed.length === 0) {
			warnings.push("Nothing left to log — use the meal log button to log remaining ingredients");
			return { plan, inventoryLots, warnings, logged: false };
		}
	}

	if (request.updateInventory) {
		const servingRows = request.servingRows ?? [];
		const toDeduct = request.inventoryDeductParts ?? consumed;
		for (const part of toDeduct) {
			if (part.quantity <= 0) continue;
			const ingredient = request.ingredients.find(i => i.ingredient === part.ingredient);
			const result = deductFromLotsFEFO(part, ingredient, inventoryLots, servingRows);
			inventoryLots = result.lots;
			warnings.push(...result.warnings);
		}
	}

	if (!entryHasRemaining(entry)) {
		planSlot.entries.splice(entryIndex, 1);
	}

	if (planSlot.entries.length === 0 && planSlot.status === "planned") {
		plan.slots = plan.slots.filter(s => s.id !== planSlot.id);
	}

	const mergeTarget = findMergeTargetLogSlot(
		plan.slots,
		request.loggedAt,
		planSlot.name,
		request.dayRolloverMinutes ?? null
	);
	if (mergeTarget) {
		appendConsumedToLogSlot(mergeTarget, entry, consumed);
	} else {
		const logSlot = createAdHocLogSlot(planSlot.name, request.loggedAt, entry, consumed);
		plan.slots.push(logSlot);
	}

	return { plan, inventoryLots, warnings, logged: true };
}

export function applyLogAllRemainingInSlot(
	plan: DayPlan,
	planSlotId: string,
	loggedAt: string,
	updateInventory: boolean,
	ingredients: Ingredient[],
	inventoryLots: InventoryLot[],
	dayRolloverMinutes: number | null = null,
	servingRows: IngredientServingRow[] = []
): LogEntryResult {
	const slot = plan.slots.find(s => s.id === planSlotId && s.status === "planned");
	if (!slot) {
		return { plan, inventoryLots, warnings: ["Meal time not found"], logged: false };
	}

	let currentPlan = JSON.parse(JSON.stringify(plan)) as DayPlan;
	let lots = inventoryLots.map(l => ({ ...l }));
	const allWarnings: string[] = [];
	let anyLogged = false;

	const entriesToLog = slot.entries.filter(entryHasRemaining).map(e => e.id);

	for (const entryId of entriesToLog) {
		const result = applyLogEntry({
			plan: currentPlan,
			planSlotId,
			entryId,
			loggedAt,
			updateInventory,
			ingredients,
			inventoryLots: lots,
			servingRows,
			dayRolloverMinutes,
		});
		currentPlan = result.plan;
		lots = result.inventoryLots;
		allWarnings.push(...result.warnings);
		if (result.logged) anyLogged = true;
	}

	const remainingSlot = currentPlan.slots.find(s => s.id === planSlotId);
	if (remainingSlot && remainingSlot.entries.length === 0) {
		currentPlan.slots = currentPlan.slots.filter(s => s.id !== planSlotId);
	}

	return { plan: currentPlan, inventoryLots: lots, warnings: allWarnings, logged: anyLogged };
}

export interface QuickLogRequest {
	plan: DayPlan;
	loggedAt: string;
	/** Name for a freshly created quick-log slot (existing quick-log slot keeps its name). */
	slotName?: string;
	entry: Pick<SlotEntry, "type" | "name" | "templateId">;
	consumed: MealPart[];
	updateInventory: boolean;
	ingredients: Ingredient[];
	inventoryLots: InventoryLot[];
	servingRows?: IngredientServingRow[];
	rolloverMinutes?: number | null;
}

export interface QuickLogResult {
	plan: DayPlan;
	inventoryLots: InventoryLot[];
	warnings: string[];
}

/** Find the most recent logged slot on the diet-day timeline. */
function findLatestLoggedSlot(slots: MealSlot[], rolloverMinutes: number | null): MealSlot | null {
	let latest: MealSlot | null = null;
	let latestTimeline = -Infinity;
	for (const slot of slots) {
		if (slot.status !== "logged" || !slot.loggedAt) continue;
		const minutes = parseLoggedTimeToMinutes(slot.loggedAt);
		if (minutes === null) continue;
		const timeline = dietDayTimelineMinutes(minutes, rolloverMinutes);
		if (timeline >= latestTimeline) {
			latest = slot;
			latestTimeline = timeline;
		}
	}
	return latest;
}

/**
 * Log a meal/ingredient directly without a planned slot. Appends to the most recent
 * quick-log slot when it is the latest logged slot; otherwise creates a new one.
 */
export function applyQuickLog(request: QuickLogRequest): QuickLogResult {
	const plan = JSON.parse(JSON.stringify(request.plan)) as DayPlan;
	const rollover = request.rolloverMinutes ?? null;
	const consumed = cloneParts(request.consumed).filter(p => p.quantity > 0);
	const warnings: string[] = [];
	let lots = request.inventoryLots;

	if (consumed.length === 0) {
		return { plan, inventoryLots: lots, warnings: ["Nothing to log"] };
	}

	if (request.updateInventory) {
		for (const part of consumed) {
			const ingredient = request.ingredients.find(i => i.ingredient === part.ingredient);
			if (!ingredient) continue;
			const result = deductFromLotsFEFO(part, ingredient, lots, request.servingRows ?? []);
			lots = result.lots;
			warnings.push(...result.warnings);
		}
	}

	const latest = findLatestLoggedSlot(plan.slots, rollover);
	if (latest && latest.quickLog) {
		appendConsumedToLogSlot(latest, { ...request.entry } as SlotEntry, consumed);
	} else {
		const slot = createAdHocLogSlot(
			request.slotName || "Quick log",
			request.loggedAt,
			request.entry,
			consumed
		);
		slot.quickLog = true;
		plan.slots.push(slot);
	}

	return { plan, inventoryLots: lots, warnings };
}

export function moveEntry(
	plan: DayPlan,
	fromSlotId: string,
	entryId: string,
	toSlotId: string | "new",
	newSlotName?: string,
	newSlotTime?: string
): DayPlan {
	const updated = JSON.parse(JSON.stringify(plan)) as DayPlan;
	const fromSlot = updated.slots.find(s => s.id === fromSlotId && s.status === "planned");
	if (!fromSlot) return plan;

	const entryIndex = fromSlot.entries.findIndex(e => e.id === entryId);
	if (entryIndex === -1) return plan;

	const [entry] = fromSlot.entries.splice(entryIndex, 1);

	let toSlot: MealSlot | undefined;
	if (toSlotId === "new") {
		toSlot = createMealSlot(newSlotName || "New meal time", newSlotTime);
		updated.slots.push(toSlot);
	} else {
		toSlot = updated.slots.find(s => s.id === toSlotId && s.status === "planned");
	}

	if (!toSlot) {
		fromSlot.entries.splice(entryIndex, 0, entry);
		return plan;
	}

	toSlot.entries.push(entry);

	if (fromSlot.entries.length === 0 && fromSlot.status === "planned") {
		updated.slots = updated.slots.filter(s => s.id !== fromSlotId);
	}

	return updated;
}
