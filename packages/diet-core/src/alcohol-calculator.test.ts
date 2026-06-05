import { describe, expect, it } from "vitest";
import {
	alcoholKcalFromGrams,
	calculatePartAlcoholG,
	ETHANOL_DENSITY_G_PER_ML,
	isAlcoholicLiquid,
} from "./alcohol-calculator";
import type { Ingredient } from "./ingredients-csv";
import type { MealPart } from "./meals-json";

const doradaBeer: Ingredient = {
	ingredient: "dorada_beer",
	unit: "100ml",
	kcal: 42,
	protein_g: 0.4,
	fat_g: 0,
	carbs_g: 3.5,
	fiber_g: 0,
	notes: "",
	skip_use_first: false,
	nutrition_base: "ml",
	nutrition_per: 100,
	abv_pct: 4.7,
};

describe("calculatePartAlcoholG", () => {
	it("returns 0 for non-ml ingredients", () => {
		const broccoli: Ingredient = { ...doradaBeer, ingredient: "brocolli", unit: "100g", nutrition_base: "g", abv_pct: null };
		const part: MealPart = { ingredient: "brocolli", quantity: 200, unit: "g" };
		expect(calculatePartAlcoholG(part, broccoli, [])).toBe(0);
	});

	it("returns 0 when abv is not set", () => {
		const juice = { ...doradaBeer, abv_pct: null };
		const part: MealPart = { ingredient: "dorada_beer", quantity: 330, unit: "ml" };
		expect(calculatePartAlcoholG(part, juice, [])).toBe(0);
	});

	it("computes alcohol for 330 ml beer at 4.7% ABV", () => {
		const part: MealPart = { ingredient: "dorada_beer", quantity: 330, unit: "ml" };
		const alcoholG = calculatePartAlcoholG(part, doradaBeer, []);
		const expected = 330 * 0.047 * ETHANOL_DENSITY_G_PER_ML;
		expect(alcoholG).toBeCloseTo(expected, 2);
		expect(alcoholG).toBeCloseTo(12.2, 1);
	});

	it("scales with serving units (330 ml can)", () => {
		const part: MealPart = { ingredient: "dorada_beer", quantity: 1, unit: "can_330" };
		const rows = [{
			ingredient: "dorada_beer",
			serving_id: "can_330",
			label: "Can (330 ml)",
			amount: 330,
			base_unit: "ml" as const,
			is_default: true,
		}];
		const alcoholG = calculatePartAlcoholG(part, doradaBeer, rows);
		expect(alcoholG).toBeCloseTo(12.2, 1);
	});
});

describe("isAlcoholicLiquid", () => {
	it("is true for ml ingredient with abv", () => {
		expect(isAlcoholicLiquid(doradaBeer)).toBe(true);
	});

	it("is false without abv", () => {
		expect(isAlcoholicLiquid({ ...doradaBeer, abv_pct: null })).toBe(false);
	});
});

describe("alcoholKcalFromGrams", () => {
	it("uses 7 kcal per gram", () => {
		expect(alcoholKcalFromGrams(10)).toBe(70);
	});
});
