import { describe, expect, it } from "vitest";
import { createMealPart, createSlotEntry } from "./meals-json";
import { calculateEntryMacros } from "./macro-calculator";
import type { Ingredient } from "./ingredients-csv";

describe("calculateEntryMacros servings", () => {
	const whey: Ingredient = {
		ingredient: "whey",
		name: "Whey",
		unit: "100g",
		kcal: 400,
		protein_g: 80,
		fat_g: 5,
		carbs_g: 10,
		fiber_g: 0,
	};

	it("multiplies macros by entry.servings without scaling parts", () => {
		const entry = createSlotEntry("meal", "Shake", [createMealPart("whey", 30, "g")]);
		entry.servings = 2;
		const macros = calculateEntryMacros(entry, [whey]);
		expect(macros.kcal).toBeCloseTo(400 * 0.3 * 2, 1);
		expect(macros.protein).toBeCloseTo(80 * 0.3 * 2, 1);
	});
});
