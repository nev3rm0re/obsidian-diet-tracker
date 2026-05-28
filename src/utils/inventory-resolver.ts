import type { Ingredient } from "./ingredients-csv";
import type { MealPart, MealSlot, SlotEntry } from "./meals-json";
import { getSlotEntries } from "./meals-json";
import type { InventoryLot, LotUrgency } from "./inventory-lots-csv";
import {
	findLotsForIngredient,
	sortLotsByFEFO,
	computeUrgency,
	shouldDeductOnLog,
	formatLotQuantity
} from "./inventory-lots-csv";
import { calculateMultiplier } from "./macro-calculator";

export interface AvailabilityResult {
	ok: boolean;
	available: number;
	required: number;
	shortage: number;
	matchingLots: InventoryLot[];
	urgency: LotUrgency | null;
	unlinked: boolean;
	canConvert: boolean;
}

export interface InventoryChange {
	lotId: string;
	lotLabel: string;
	ingredientId: string;
	partSummary: string;
	before: number;
	after: number;
	unit: string;
	applied: boolean;
	skipReason?: string;
}

export interface DeductionResult {
	lots: InventoryLot[];
	fulfilled: number;
	remainder: number;
	warnings: string[];
	changes: InventoryChange[];
}

export function resolveIngredientToLots(ingredientId: string, lots: InventoryLot[]): InventoryLot[] {
	return sortLotsByFEFO(findLotsForIngredient(lots, ingredientId));
}

function lotQuantityInPartUnits(
	lot: InventoryLot,
	partUnit: string,
	ingredientUnit: string
): number | null {
	if (lot.quantity === null) return null;

	const lotUnit = lot.unit.toLowerCase();
	const partUnitLower = partUnit.toLowerCase();

	if (lotUnit === partUnitLower || lotUnit === "" || partUnitLower === "") {
		return lot.quantity;
	}

	const lotAsIngredientUnits = calculateMultiplier(lot.quantity, lot.unit, ingredientUnit);
	const partAsIngredientUnits = calculateMultiplier(1, partUnit, ingredientUnit);
	if (partAsIngredientUnits === 0) return null;
	return lotAsIngredientUnits / partAsIngredientUnits;
}

function partQuantityInLotUnits(
	partQuantity: number,
	partUnit: string,
	lotUnit: string,
	ingredientUnit: string
): number | null {
	if (lotUnit.toLowerCase() === partUnit.toLowerCase() || partUnit === "") {
		return partQuantity;
	}

	const partInIngredientUnits = calculateMultiplier(partQuantity, partUnit, ingredientUnit);
	const oneLotUnitInIngredientUnits = calculateMultiplier(1, lotUnit, ingredientUnit);
	if (oneLotUnitInIngredientUnits === 0) return null;
	return partInIngredientUnits / oneLotUnitInIngredientUnits;
}

function partSummary(part: MealPart): string {
	return `${part.quantity}${part.unit ? " " + part.unit : ""} ${part.ingredient.replace(/_/g, " ")}`;
}

export function checkPartAvailability(
	part: MealPart,
	ingredient: Ingredient | undefined,
	lots: InventoryLot[],
	today: Date = new Date()
): AvailabilityResult {
	const deductableLots = ingredient
		? resolveIngredientToLots(part.ingredient, lots).filter(shouldDeductOnLog)
		: [];

	if (!ingredient || deductableLots.length === 0) {
		const allLinked = ingredient ? resolveIngredientToLots(part.ingredient, lots) : [];
		return {
			ok: allLinked.length > 0 && !shouldDeductOnLog(allLinked[0]),
			available: 0,
			required: part.quantity,
			shortage: part.quantity,
			matchingLots: allLinked,
			urgency: null,
			unlinked: allLinked.length === 0,
			canConvert: false
		};
	}

	let available = 0;
	let canConvert = true;

	for (const lot of deductableLots) {
		const converted = lotQuantityInPartUnits(lot, part.unit, ingredient.unit);
		if (converted === null) {
			canConvert = false;
		} else {
			available += converted;
		}
	}

	const shortage = Math.max(0, part.quantity - available);
	const sortedLots = sortLotsByFEFO(deductableLots, today);
	const mostUrgent = sortedLots.length > 0 ? computeUrgency(sortedLots[0], today) : null;

	return {
		ok: available >= part.quantity,
		available,
		required: part.quantity,
		shortage,
		matchingLots: sortedLots,
		urgency: mostUrgent,
		unlinked: false,
		canConvert
	};
}

export function previewEntryInventoryChanges(
	entry: SlotEntry,
	ingredients: Ingredient[],
	lots: InventoryLot[],
	partsOverride?: MealPart[]
): InventoryChange[] {
	let simulated = lots.map(l => ({ ...l }));
	const allChanges: InventoryChange[] = [];
	const parts = partsOverride ?? entry.parts.filter(p => p.quantity > 0);

	for (const part of parts) {
		if (!entry.show) continue;
		const ingredient = ingredients.find(i => i.ingredient === part.ingredient);
		const result = deductFromLotsFEFO(part, ingredient, simulated);
		simulated = result.lots;
		allChanges.push(...result.changes);
	}

	return allChanges;
}

export function previewSlotInventoryChanges(
	slot: MealSlot,
	ingredients: Ingredient[],
	lots: InventoryLot[]
): InventoryChange[] {
	let simulated = lots.map(l => ({ ...l }));
	const allChanges: InventoryChange[] = [];

	for (const entry of getSlotEntries(slot)) {
		if (!entry.show) continue;
		for (const part of entry.parts) {
			if (part.quantity <= 0) continue;
			const ingredient = ingredients.find(i => i.ingredient === part.ingredient);
			const result = deductFromLotsFEFO(part, ingredient, simulated);
			simulated = result.lots;
			allChanges.push(...result.changes);
		}
	}

	return allChanges;
}

export function deductFromLotsFEFO(
	part: MealPart,
	ingredient: Ingredient | undefined,
	lots: InventoryLot[],
	today: Date = new Date()
): DeductionResult {
	const updatedLots = lots.map(l => ({ ...l }));
	const warnings: string[] = [];
	const changes: InventoryChange[] = [];

	if (!ingredient) {
		warnings.push(`Unknown ingredient: ${part.ingredient}`);
		return { lots: updatedLots, fulfilled: 0, remainder: part.quantity, warnings, changes };
	}

	const allMatching = resolveIngredientToLots(part.ingredient, updatedLots);
	const matchingLots = allMatching.filter(shouldDeductOnLog);

	if (matchingLots.length === 0) {
		if (allMatching.length > 0) {
			changes.push({
				lotId: "",
				lotLabel: allMatching[0].label,
				ingredientId: part.ingredient,
				partSummary: partSummary(part),
				before: allMatching[0].quantity ?? 0,
				after: allMatching[0].quantity ?? 0,
				unit: allMatching[0].unit,
				applied: false,
				skipReason: "Not tracked (single sealed item)"
			});
		}
		return { lots: updatedLots, fulfilled: 0, remainder: 0, warnings, changes };
	}

	let remaining = part.quantity;
	let fulfilled = 0;

	for (const lotRef of matchingLots) {
		if (remaining <= 0) break;

		const lotIndex = updatedLots.findIndex(l => l.id === lotRef.id);
		if (lotIndex === -1 || updatedLots[lotIndex].quantity === null) continue;

		const lot = updatedLots[lotIndex];
		const before = lot.quantity ?? 0;

		const deductInLotUnits = partQuantityInLotUnits(
			remaining,
			part.unit,
			lot.unit,
			ingredient.unit
		);

		if (deductInLotUnits === null) {
			warnings.push(`Cannot convert units for ${part.ingredient} (${part.unit} → ${lot.unit})`);
			continue;
		}

		const toDeduct = Math.min(deductInLotUnits, before);

		if (toDeduct <= 0) continue;

		const fulfilledInPartUnits = lotQuantityInPartUnits(
			{ ...lot, quantity: toDeduct },
			part.unit,
			ingredient.unit
		);

		lot.quantity = Math.max(0, before - toDeduct);
		const after = lot.quantity;

		if (before !== after) {
			changes.push({
				lotId: lot.id,
				lotLabel: lot.label,
				ingredientId: part.ingredient,
				partSummary: partSummary(part),
				before,
				after,
				unit: lot.unit,
				applied: true
			});
		}

		if (fulfilledInPartUnits !== null) {
			fulfilled += fulfilledInPartUnits;
			remaining -= fulfilledInPartUnits;
		}
	}

	if (remaining > 0.001) {
		warnings.push(`Insufficient ${part.ingredient}: ${remaining.toFixed(1)}${part.unit ? " " + part.unit : ""} short`);
	}

	return { lots: updatedLots, fulfilled, remainder: remaining, warnings, changes };
}

export function formatInventoryChange(change: InventoryChange): string {
	if (!change.applied) {
		return `${change.partSummary}: ${change.skipReason || "skipped"}`;
	}
	return `${change.lotLabel}: ${formatLotQuantity(change.before)}${change.unit} → ${formatLotQuantity(change.after)}${change.unit}`;
}
