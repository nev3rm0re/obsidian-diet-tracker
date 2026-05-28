import { describe, expect, it } from "vitest";
import { getExpiringLots, type InventoryLot } from "./inventory-lots-csv";

function lot(overrides: Partial<InventoryLot> = {}): InventoryLot {
	return {
		id: "lot-1",
		ingredient_id: "vinegar",
		label: "Apple cider vinegar",
		state: "open",
		quantity: 1,
		unit: "bottle",
		expiry_date: "",
		opened_date: "",
		days_after_open: null,
		pack_size: null,
		skip_use_first: false,
		notes: "",
		...overrides
	};
}

describe("getExpiringLots", () => {
	it("includes open packs without dates as use-first candidates", () => {
		const result = getExpiringLots([lot()]);
		expect(result).toHaveLength(1);
		expect(result[0].urgency.tier).toBe("soon");
	});

	it("excludes lots marked skip_use_first", () => {
		const result = getExpiringLots([lot({ skip_use_first: true })]);
		expect(result).toHaveLength(0);
	});

	it("excludes lots whose ingredient is marked skip_use_first", () => {
		const skip = new Set(["vinegar"]);
		const result = getExpiringLots([lot()], 5, new Date(), 3, skip);
		expect(result).toHaveLength(0);
	});

	it("still includes urgent dated lots when not skipped", () => {
		const tomorrow = new Date();
		tomorrow.setDate(tomorrow.getDate() + 1);
		const date = tomorrow.toISOString().split("T")[0];
		const result = getExpiringLots([lot({ expiry_date: date, state: "closed" })]);
		expect(result).toHaveLength(1);
		expect(result[0].urgency.tier).toBe("critical");
	});
});
