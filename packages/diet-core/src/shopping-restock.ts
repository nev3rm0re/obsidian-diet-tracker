import type { InventoryLot } from "./inventory-lots-csv";
import { generateLotId } from "./inventory-lots-csv";
import type { RestockEntry } from "./restock-log-csv";
import { generateRestockId, toLocalDateTimeString } from "./restock-log-csv";
import type { ShoppingListItem } from "./shopping-list-csv";

export interface RestockFromShoppingOptions {
	label?: string;
	restockedAt?: string;
}

export interface RestockFromShoppingResult {
	lots: InventoryLot[];
	lot: InventoryLot;
	restockEntry: RestockEntry;
	merged: boolean;
}

function emptyLotFields(): Pick<
	InventoryLot,
	"state" | "expiry_date" | "opened_date" | "days_after_open" | "pack_size" | "skip_use_first"
> {
	return {
		state: "closed",
		expiry_date: "",
		opened_date: "",
		days_after_open: null,
		pack_size: null,
		skip_use_first: false,
	};
}

/** Add shopping item to inventory — merges into existing lot with same ingredient + unit. */
export function restockFromShoppingItem(
	item: Pick<ShoppingListItem, "ingredient_id" | "quantity" | "unit">,
	lots: InventoryLot[],
	options: RestockFromShoppingOptions = {}
): RestockFromShoppingResult {
	const updatedLots = lots.map(l => ({ ...l }));
	const unit = item.unit || "";
	const existingIndex = updatedLots.findIndex(
		l =>
			l.ingredient_id === item.ingredient_id &&
			l.unit === unit &&
			(l.quantity ?? 0) > 0
	);

	const restockedAt = options.restockedAt ?? toLocalDateTimeString(new Date());
	let lot: InventoryLot;
	let merged = false;

	if (existingIndex >= 0) {
		const existing = updatedLots[existingIndex];
		existing.quantity = (existing.quantity ?? 0) + item.quantity;
		lot = existing;
		merged = true;
	} else {
		lot = {
			id: generateLotId(),
			ingredient_id: item.ingredient_id,
			label: options.label ?? item.ingredient_id.replace(/_/g, " "),
			quantity: item.quantity,
			unit,
			notes: "",
			remind_on: "",
			...emptyLotFields(),
		};
		updatedLots.push(lot);
	}

	const restockEntry: RestockEntry = {
		id: generateRestockId(),
		ingredient_id: item.ingredient_id,
		quantity: item.quantity,
		unit,
		restocked_at: restockedAt,
		lot_id: lot.id,
		notes: merged ? "merged into existing lot" : "",
	};

	return { lots: updatedLots, lot, restockEntry, merged };
}
