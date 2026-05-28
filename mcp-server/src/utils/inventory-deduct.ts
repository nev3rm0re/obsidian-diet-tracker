import type { Ingredient, MealPart } from "./types.js";
import type { InventoryLot } from "./inventory-lots-csv.js";
import {
	findLotsForIngredient,
	sortLotsByFEFO,
	shouldDeductOnLog
} from "./inventory-lots-csv.js";
import { calculateMultiplier } from "./calculator.js";

function resolveIngredientToLots(ingredientId: string, lots: InventoryLot[]): InventoryLot[] {
	return sortLotsByFEFO(findLotsForIngredient(lots, ingredientId));
}

function lotQuantityInPartUnits(lot: InventoryLot, partUnit: string, ingredientUnit: string): number | null {
	if (lot.quantity === null) return null;
	const lotUnit = lot.unit.toLowerCase();
	const partUnitLower = partUnit.toLowerCase();
	if (lotUnit === partUnitLower || lotUnit === "" || partUnitLower === "") return lot.quantity;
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
	if (lotUnit.toLowerCase() === partUnit.toLowerCase() || partUnit === "") return partQuantity;
	const partInIngredientUnits = calculateMultiplier(partQuantity, partUnit, ingredientUnit);
	const oneLotUnitInIngredientUnits = calculateMultiplier(1, lotUnit, ingredientUnit);
	if (oneLotUnitInIngredientUnits === 0) return null;
	return partInIngredientUnits / oneLotUnitInIngredientUnits;
}

export function deductFromLotsFEFO(
	part: MealPart,
	ingredient: Ingredient | undefined,
	lots: InventoryLot[]
): { lots: InventoryLot[]; warnings: string[] } {
	const updatedLots = lots.map(l => ({ ...l }));
	const warnings: string[] = [];

	if (!ingredient) {
		warnings.push(`Unknown ingredient: ${part.ingredient}`);
		return { lots: updatedLots, warnings };
	}

	const matchingLots = resolveIngredientToLots(part.ingredient, updatedLots).filter(shouldDeductOnLog);
	if (matchingLots.length === 0) return { lots: updatedLots, warnings };

	let remaining = part.quantity;

	for (const lotRef of matchingLots) {
		if (remaining <= 0) break;
		const lotIndex = updatedLots.findIndex(l => l.id === lotRef.id);
		if (lotIndex === -1 || updatedLots[lotIndex].quantity === null) continue;

		const lot = updatedLots[lotIndex];
		const before = lot.quantity ?? 0;
		const deductInLotUnits = partQuantityInLotUnits(remaining, part.unit, lot.unit, ingredient.unit);
		if (deductInLotUnits === null) {
			warnings.push(`Cannot convert units for ${part.ingredient}`);
			continue;
		}

		const toDeduct = Math.min(deductInLotUnits, before);
		if (toDeduct <= 0) continue;

		const fulfilledInPartUnits = lotQuantityInPartUnits({ ...lot, quantity: toDeduct }, part.unit, ingredient.unit);
		lot.quantity = Math.max(0, before - toDeduct);
		if (fulfilledInPartUnits !== null) remaining -= fulfilledInPartUnits;
	}

	if (remaining > 0.001) {
		warnings.push(`Insufficient ${part.ingredient}: ${remaining.toFixed(1)}${part.unit ? " " + part.unit : ""} short`);
	}

	return { lots: updatedLots, warnings };
}
