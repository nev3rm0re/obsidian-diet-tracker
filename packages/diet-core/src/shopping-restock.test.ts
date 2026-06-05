import { describe, expect, it } from "vitest";
import { restockFromShoppingItem } from "./shopping-restock";
import type { InventoryLot } from "./inventory-lots-csv";

describe("restockFromShoppingItem", () => {
	it("merges into existing lot with same ingredient and unit", () => {
		const lots: InventoryLot[] = [
			{
				id: "lot-1",
				ingredient_id: "rice",
				label: "Rice",
				state: "closed",
				quantity: 2,
				unit: "pouch",
				expiry_date: "",
				opened_date: "",
				days_after_open: null,
				pack_size: null,
				skip_use_first: false,
				notes: "",
				remind_on: "",
			},
		];

		const result = restockFromShoppingItem(
			{ ingredient_id: "rice", quantity: 4, unit: "pouch" },
			lots
		);

		expect(result.merged).toBe(true);
		expect(result.lot.quantity).toBe(6);
		expect(result.lots).toHaveLength(1);
	});

	it("creates new lot when none exists", () => {
		const result = restockFromShoppingItem(
			{ ingredient_id: "milk", quantity: 1, unit: "pack" },
			[]
		);
		expect(result.merged).toBe(false);
		expect(result.lots).toHaveLength(1);
		expect(result.lot.ingredient_id).toBe("milk");
	});
});
