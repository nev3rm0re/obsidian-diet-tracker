import { describe, expect, it } from "vitest";
import { reconcileLot } from "./inventory-reconcile";
import type { InventoryLot } from "./inventory-lots-csv";

function lot(overrides: Partial<InventoryLot> = {}): InventoryLot {
	return {
		id: "lot-1",
		ingredient_id: "beer",
		label: "Beer",
		state: "closed",
		quantity: 6,
		unit: "1can_330ml",
		expiry_date: "",
		opened_date: "",
		days_after_open: null,
		pack_size: null,
		skip_use_first: false,
		notes: "",
		remind_on: "",
		...overrides,
	};
}

describe("reconcileLot", () => {
	it("sets the lot to the actual quantity and computes delta", () => {
		const result = reconcileLot({ lot: lot(), actualQuantity: 4, reason: "correction" });
		expect(result.lot.quantity).toBe(4);
		expect(result.delta).toBe(2);
		expect(result.consumedPart).toBeNull();
	});

	it("produces a consumed part when reason is consumed and stock dropped", () => {
		const result = reconcileLot({ lot: lot(), actualQuantity: 4, reason: "consumed" });
		expect(result.consumedPart).toEqual({ ingredient: "beer", quantity: 2, unit: "1can_330ml" });
	});

	it("does not log anything when thrown away", () => {
		const result = reconcileLot({ lot: lot(), actualQuantity: 4, reason: "discarded" });
		expect(result.lot.quantity).toBe(4);
		expect(result.consumedPart).toBeNull();
	});

	it("never produces a consumed part when stock increased", () => {
		const result = reconcileLot({ lot: lot({ quantity: 2 }), actualQuantity: 5, reason: "consumed" });
		expect(result.delta).toBe(-3);
		expect(result.consumedPart).toBeNull();
	});
});
