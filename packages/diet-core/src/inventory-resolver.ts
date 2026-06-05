import type { Ingredient } from "./ingredients-csv";
import type { IngredientServingRow } from "./ingredient-servings-csv";
import { resolvePartServing, formatPartUnitDisplay } from "./ingredient-serving-resolver";
import type { MealPart, MealSlot, SlotEntry } from "./meals-json";
import { getSlotEntries } from "./meals-json";
import type { InventoryLot, LotUrgency } from "./inventory-lots-csv";
import {
	findLotsForIngredient,
	sortLotsByFEFO,
	computeUrgency,
	shouldDeductOnLog,
	formatLotQuantity,
} from "./inventory-lots-csv";
import { formatLotDisplay } from "./lot-display";
import { toBaseQuantity } from "./serving-units";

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
	beforeDisplay?: string;
	afterDisplay?: string;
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
	part: MealPart,
	ingredient: Ingredient,
	servingRows: IngredientServingRow[]
): number | null {
	if (lot.quantity === null) return null;

	if (lot.unit.toLowerCase() === part.unit.toLowerCase() || !part.unit || !lot.unit) {
		return lot.quantity;
	}

	const lotPart: MealPart = { ingredient: lot.ingredient_id, quantity: lot.quantity, unit: lot.unit };
	const lotServing = resolvePartServing(lotPart, ingredient, servingRows);
	const partServing = resolvePartServing(part, ingredient, servingRows);
	const lotBase = toBaseQuantity(lot.quantity, lotServing);
	const onePartBase = toBaseQuantity(1, partServing);
	if (lotBase.unit !== onePartBase.unit) return null;
	if (onePartBase.amount === 0) return null;
	return lotBase.amount / onePartBase.amount;
}

function partQuantityInLotUnits(
	partQuantity: number,
	part: MealPart,
	lot: InventoryLot,
	ingredient: Ingredient,
	servingRows: IngredientServingRow[]
): number | null {
	if (lot.unit.toLowerCase() === part.unit.toLowerCase() || !part.unit) {
		return partQuantity;
	}

	const scaledPart: MealPart = { ...part, quantity: partQuantity };
	const lotPart: MealPart = { ingredient: lot.ingredient_id, quantity: 1, unit: lot.unit };
	const partServing = resolvePartServing(scaledPart, ingredient, servingRows);
	const lotServing = resolvePartServing(lotPart, ingredient, servingRows);
	const partBase = toBaseQuantity(partQuantity, partServing);
	if (lotServing.amount === 0) return null;
	if (partBase.unit !== lotServing.baseUnit) return null;
	return partBase.amount / lotServing.amount;
}

function partSummary(part: MealPart): string {
	return `${part.quantity}${part.unit ? " " + part.unit : ""} ${part.ingredient.replace(/_/g, " ")}`;
}

function roundLotQty(value: number): number {
	return Math.round(value * 100) / 100;
}

export function checkPartAvailability(
	part: MealPart,
	ingredient: Ingredient | undefined,
	lots: InventoryLot[],
	servingRows: IngredientServingRow[] = [],
	today: Date = new Date()
): AvailabilityResult {
	const deductableLots = ingredient
		? resolveIngredientToLots(part.ingredient, lots).filter(shouldDeductOnLog)
		: [];

	if (!ingredient || deductableLots.length === 0) {
		const allLinked = ingredient ? resolveIngredientToLots(part.ingredient, lots) : [];
		return {
			ok: allLinked.length === 0,
			available: 0,
			required: part.quantity,
			shortage: part.quantity,
			matchingLots: allLinked,
			urgency: null,
			unlinked: allLinked.length === 0,
			canConvert: false,
		};
	}

	let available = 0;
	let canConvert = true;

	for (const lot of deductableLots) {
		const converted = lotQuantityInPartUnits(lot, part, ingredient, servingRows);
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
		canConvert,
	};
}

export function hasInventoryForParts(
	parts: MealPart[],
	ingredients: Ingredient[],
	lots: InventoryLot[],
	servingRows: IngredientServingRow[] = []
): boolean {
	for (const part of parts) {
		if (part.quantity <= 0) continue;
		const ingredient = ingredients.find(i => i.ingredient === part.ingredient);
		const matching = ingredient ? findLotsForIngredient(lots, part.ingredient) : [];
		if (matching.length === 0) continue;
		const availability = checkPartAvailability(part, ingredient, lots, servingRows);
		if (availability.matchingLots.length > 0) return true;
	}
	return false;
}

export function previewEntryInventoryChanges(
	entry: SlotEntry,
	ingredients: Ingredient[],
	lots: InventoryLot[],
	partsOverride?: MealPart[],
	servingRows: IngredientServingRow[] = []
): InventoryChange[] {
	let simulated = lots.map(l => ({ ...l }));
	const allChanges: InventoryChange[] = [];
	const parts = partsOverride ?? entry.parts.filter(p => p.quantity > 0);

	for (const part of parts) {
		if (!entry.show) continue;
		const ingredient = ingredients.find(i => i.ingredient === part.ingredient);
		const result = deductFromLotsFEFO(part, ingredient, simulated, servingRows);
		simulated = result.lots;
		allChanges.push(...result.changes);
	}

	return allChanges;
}

export function previewSlotInventoryChanges(
	slot: MealSlot,
	ingredients: Ingredient[],
	lots: InventoryLot[],
	servingRows: IngredientServingRow[] = []
): InventoryChange[] {
	let simulated = lots.map(l => ({ ...l }));
	const allChanges: InventoryChange[] = [];

	for (const entry of getSlotEntries(slot)) {
		if (!entry.show) continue;
		for (const part of entry.parts) {
			if (part.quantity <= 0) continue;
			const ingredient = ingredients.find(i => i.ingredient === part.ingredient);
			const result = deductFromLotsFEFO(part, ingredient, simulated, servingRows);
			simulated = result.lots;
			allChanges.push(...result.changes);
		}
	}

	return allChanges;
}

export interface PartInventoryStock {
	available: number;
	canConvert: boolean;
	hasStock: boolean;
}

/** Total on-hand quantity for an ingredient, expressed in the meal part's unit. */
export function getPartInventoryStock(
	part: MealPart,
	ingredient: Ingredient | undefined,
	lots: InventoryLot[],
	servingRows: IngredientServingRow[] = []
): PartInventoryStock {
	if (!ingredient || !part.unit) {
		return { available: 0, canConvert: false, hasStock: false };
	}

	const matching = findLotsForIngredient(lots, part.ingredient).filter(l => (l.quantity ?? 0) > 0);
	if (matching.length === 0) {
		return { available: 0, canConvert: true, hasStock: false };
	}

	let available = 0;
	let canConvert = true;

	for (const lot of matching) {
		const converted = lotQuantityInPartUnits(lot, part, ingredient, servingRows);
		if (converted === null) {
			canConvert = false;
		} else {
			available += converted;
		}
	}

	return {
		available: roundLotQty(available),
		canConvert,
		hasStock: true,
	};
}

/** Hint like "(8 pouches left)" for a planned part row — inventory stock, not plan progress. */
export function formatPartInventoryStockHint(
	part: MealPart,
	ingredient: Ingredient | undefined,
	lots: InventoryLot[],
	servingRows: IngredientServingRow[] = []
): string | null {
	if (part.quantity <= 0) return null;

	const stock = getPartInventoryStock(part, ingredient, lots, servingRows);
	if (!stock.hasStock || !stock.canConvert || stock.available <= 0) return null;

	const stockPart: MealPart = {
		ingredient: part.ingredient,
		quantity: stock.available,
		unit: part.unit,
	};
	const label = formatPartUnitDisplay(stockPart, ingredient, servingRows);
	return ` (${label} left)`;
}

export function deductFromLotsFEFO(
	part: MealPart,
	ingredient: Ingredient | undefined,
	lots: InventoryLot[],
	servingRows: IngredientServingRow[] = [],
	today: Date = new Date()
): DeductionResult {
	const updatedLots = lots.map(l => ({ ...l }));
	const warnings: string[] = [];
	const changes: InventoryChange[] = [];

	if (!ingredient) {
		warnings.push(`Unknown ingredient: ${part.ingredient}`);
		return { lots: updatedLots, fulfilled: 0, remainder: part.quantity, warnings, changes };
	}

	const matchingLots = resolveIngredientToLots(part.ingredient, updatedLots).filter(shouldDeductOnLog);

	if (matchingLots.length === 0) {
		return { lots: updatedLots, fulfilled: 0, remainder: part.quantity, warnings, changes };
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
			part,
			lot,
			ingredient,
			servingRows
		);

		if (deductInLotUnits === null) {
			warnings.push(`Cannot convert units for ${part.ingredient} (${part.unit} → ${lot.unit})`);
			continue;
		}

		const toDeduct = Math.min(deductInLotUnits, before);

		if (toDeduct <= 0) continue;

		const fulfilledInPartUnits = lotQuantityInPartUnits(
			{ ...lot, quantity: toDeduct },
			part,
			ingredient,
			servingRows
		);

		lot.quantity = roundLotQty(Math.max(0, before - toDeduct));
		const after = lot.quantity;

		if (before !== after) {
			const beforeLot = { ...lot, quantity: before };
			changes.push({
				lotId: lot.id,
				lotLabel: lot.label,
				ingredientId: part.ingredient,
				partSummary: partSummary(part),
				before,
				after,
				unit: lot.unit,
				beforeDisplay: formatLotDisplay(beforeLot, ingredient, servingRows),
				afterDisplay: formatLotDisplay(lot, ingredient, servingRows),
				applied: true,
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
	if (change.beforeDisplay && change.afterDisplay) {
		return `${change.lotLabel}: ${change.beforeDisplay} → ${change.afterDisplay}`;
	}
	return `${change.lotLabel}: ${formatLotQuantity(change.before)}${change.unit} → ${formatLotQuantity(change.after)}${change.unit}`;
}
