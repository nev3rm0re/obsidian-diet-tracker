import { describe, expect, it } from "vitest";
import type { Ingredient } from "./ingredients-csv";
import type { InventoryLot } from "./inventory-lots-csv";
import {
	formatLotDisplayParts,
	formatRemindDaysLabel,
	remindDaysLeft,
} from "./lot-display";

const arroz: Ingredient = {
	ingredient: "arroz_ultracongelado_hacendado",
	unit: "1pouch_167g",
	kcal: 211,
	protein_g: 4.5,
	fat_g: 0.5,
	carbs_g: 47,
	fiber_g: 0.7,
	notes: "",
	skip_use_first: false,
};

function lot(overrides: Partial<InventoryLot> = {}): InventoryLot {
	return {
		id: "lot-1",
		ingredient_id: arroz.ingredient,
		label: "Arroz",
		state: "closed",
		quantity: 8,
		unit: "pouch",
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

describe("formatLotDisplayParts", () => {
	it("splits serving qty and base equivalent", () => {
		const parts = formatLotDisplayParts(lot(), arroz, []);
		expect(parts.primary).toBe("8 pouch (167 g)");
		expect(parts.secondary).toBe("1336 g");
	});

	it("omits secondary for raw grams", () => {
		const parts = formatLotDisplayParts(
			lot({ quantity: 250, unit: "g" }),
			arroz,
			[]
		);
		expect(parts.primary).toBe("250 g");
		expect(parts.secondary).toBeNull();
	});
});

describe("remindDaysLeft", () => {
	it("returns days until remind date", () => {
		expect(remindDaysLeft("2026-05-25", "2026-05-23")).toBe(2);
		expect(formatRemindDaysLabel(2)).toBe("2d");
		expect(formatRemindDaysLabel(0)).toBe("today");
		expect(formatRemindDaysLabel(-1)).toBe("1d overdue");
	});
});
