import type { MealPart } from "./meals-json";
import type { InventoryLot } from "./inventory-lots-csv";

/**
 * Why an inventory count changed during a reconcile / review:
 * - `correction`: the previous count was wrong; no calories to account for.
 * - `consumed`: the missing amount was eaten but never logged → log it to a day.
 * - `discarded`: the missing amount was thrown away → not assigned to any day.
 */
export type ReconcileReason = "correction" | "consumed" | "discarded";

export interface ReconcileLotInput {
	lot: InventoryLot;
	/** The corrected, actual quantity now in stock. */
	actualQuantity: number;
	reason: ReconcileReason;
}

export interface ReconcileLotResult {
	/** Lot with quantity set to the actual count. */
	lot: InventoryLot;
	/** Previous quantity minus actual; positive means stock was reduced. */
	delta: number;
	/** The part to log to a day — only set when reason is `consumed` and delta > 0. */
	consumedPart: MealPart | null;
}

export function reconcileLot(input: ReconcileLotInput): ReconcileLotResult {
	const previous = input.lot.quantity ?? 0;
	const actual = Math.max(0, input.actualQuantity);
	const delta = previous - actual;
	const lot: InventoryLot = { ...input.lot, quantity: actual };

	let consumedPart: MealPart | null = null;
	if (input.reason === "consumed" && delta > 0 && input.lot.ingredient_id) {
		consumedPart = {
			ingredient: input.lot.ingredient_id,
			quantity: delta,
			unit: input.lot.unit,
		};
	}

	return { lot, delta, consumedPart };
}
