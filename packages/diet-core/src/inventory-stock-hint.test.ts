import { describe, expect, it } from "vitest";
import type { Ingredient } from "./ingredients-csv";
import type { IngredientServingRow } from "./ingredient-servings-csv";
import type { InventoryLot } from "./inventory-lots-csv";
import { formatPartInventoryStockHint, getPartInventoryStock } from "./inventory-resolver";
import type { MealPart } from "./meals-json";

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

const banana: Ingredient = {
	ingredient: "banana",
	display_name: "Banana",
	unit: "100g",
	kcal: 89,
	protein_g: 1.1,
	fat_g: 0.3,
	carbs_g: 23,
	fiber_g: 2.6,
	notes: "",
	skip_use_first: false,
};

const bananaServings: IngredientServingRow[] = [
	{
		ingredient: "banana",
		serving_id: "medium",
		label: "Medium banana",
		amount: 120,
		base_unit: "g",
		is_default: true,
	},
];

function lot(overrides: Partial<InventoryLot>): InventoryLot {
	return {
		id: "lot-1",
		ingredient_id: "arroz_ultracongelado_hacendado",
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

describe("getPartInventoryStock", () => {
	it("returns total pouches in stock for arroz planned as 2 pouches", () => {
		const part: MealPart = {
			ingredient: arroz.ingredient,
			quantity: 2,
			unit: "pouch",
			plannedTotal: 334,
		};
		const stock = getPartInventoryStock(part, arroz, [lot({ quantity: 8, unit: "pouch" })], []);
		expect(stock.hasStock).toBe(true);
		expect(stock.canConvert).toBe(true);
		expect(stock.available).toBe(8);
	});

	it("returns banana count in medium units, not planned quantity", () => {
		const part: MealPart = {
			ingredient: banana.ingredient,
			quantity: 3,
			unit: "medium",
			plannedTotal: 120,
		};
		const stock = getPartInventoryStock(
			part,
			banana,
			[
				lot({
					ingredient_id: banana.ingredient,
					quantity: 5,
					unit: "medium",
				}),
			],
			bananaServings
		);
		expect(stock.available).toBe(5);
	});
});

describe("formatPartInventoryStockHint", () => {
	it("shows inventory stock, not planned qty vs plannedTotal", () => {
		const part: MealPart = {
			ingredient: arroz.ingredient,
			quantity: 2,
			unit: "pouch",
			plannedTotal: 334,
		};
		const hint = formatPartInventoryStockHint(
			part,
			arroz,
			[lot({ quantity: 8, unit: "pouch" })],
			[]
		);
		expect(hint).toMatch(/\(8 .+ left\)/);
		expect(hint).not.toContain("334");
		expect(hint).not.toContain("2 of");
	});

	it("shows banana stock in serving units", () => {
		const part: MealPart = {
			ingredient: banana.ingredient,
			quantity: 3,
			unit: "medium",
			plannedTotal: 120,
		};
		const hint = formatPartInventoryStockHint(
			part,
			banana,
			[
				lot({
					ingredient_id: banana.ingredient,
					quantity: 5,
					unit: "medium",
				}),
			],
			bananaServings
		);
		expect(hint).toBe(" (5 Medium banana left)");
	});

	it("returns null when ingredient is not in inventory", () => {
		const part: MealPart = {
			ingredient: arroz.ingredient,
			quantity: 2,
			unit: "pouch",
		};
		expect(formatPartInventoryStockHint(part, arroz, [], [])).toBeNull();
	});
});
