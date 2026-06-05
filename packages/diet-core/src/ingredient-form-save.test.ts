import { describe, expect, it } from "vitest";
import { formatIngredientsCSV, parseIngredientsCSV } from "./ingredients-csv";
import {
	formatIngredientServingsCSV,
	parseIngredientServingsCSV,
} from "./ingredient-servings-csv";
import { getAvailableServings, getDefaultPartUnit } from "./ingredient-serving-resolver";
import {
	applyIngredientFormSave,
	buildIngredientFormPayload,
	wantsAddCustomServing,
} from "./ingredient-form-save";

const baseFields = {
	displayName: "Popcorn",
	nutritionBase: "g" as const,
	referenceAmount: 100,
	kcal: 400,
	protein_g: 10,
	fat_g: 12,
	carbs_g: 50,
	fiber_g: 5,
	abv_pct: null,
	notes: "",
};

describe("wantsAddCustomServing", () => {
	it("is true when checkbox is checked", () => {
		expect(wantsAddCustomServing({ checkboxChecked: true, servingId: "" })).toBe(true);
	});

	it("is true when serving id is filled even if checkbox is off", () => {
		expect(wantsAddCustomServing({ checkboxChecked: false, servingId: "bag" })).toBe(true);
	});
});

describe("buildIngredientFormPayload", () => {
	it("includes initialServing when addCustomServing is set", () => {
		const result = buildIngredientFormPayload("add", undefined, {
			...baseFields,
			addCustomServing: true,
			servingId: "bag",
			servingLabel: "Bag (50 g)",
			servingAmount: 50,
		});

		expect(result.ok).toBe(true);
		if (!result.ok) return;

		expect(result.payload.initialServing).toMatchObject({
			ingredient: "popcorn",
			serving_id: "bag",
			label: "Bag (50 g)",
			amount: 50,
			base_unit: "g",
			is_default: true,
		});
		expect(result.payload.ingredient.default_serving_id).toBe("bag");
	});

	it("includes initialServing when serving id is set (checkbox not required)", () => {
		const result = buildIngredientFormPayload("add", undefined, {
			...baseFields,
			addCustomServing: wantsAddCustomServing({ checkboxChecked: false, servingId: "bag" }),
			servingId: "bag",
			servingLabel: "Bag (50 g)",
			servingAmount: 50,
		});

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.payload.initialServing?.serving_id).toBe("bag");
	});

	it("omits initialServing when addCustomServing is false", () => {
		const result = buildIngredientFormPayload("add", undefined, {
			...baseFields,
			addCustomServing: false,
			servingId: "",
			servingLabel: "",
		});

		expect(result.ok).toBe(true);
		if (!result.ok) return;

		expect(result.payload.initialServing).toBeUndefined();
		expect(result.payload.ingredient.default_serving_id).toBe("g");
	});
});

describe("applyIngredientFormSave", () => {
	it("adds custom log unit to servings and persists through CSV roundtrip", () => {
		const built = buildIngredientFormPayload("add", undefined, {
			...baseFields,
			addCustomServing: true,
			servingId: "bag",
			servingLabel: "Bag (50 g)",
			servingAmount: 50,
		});
		expect(built.ok).toBe(true);
		if (!built.ok) return;

		const applied = applyIngredientFormSave([], [], "add", built.payload);
		expect(applied.shouldSaveServings).toBe(true);
		expect(applied.servings).toHaveLength(1);
		expect(applied.ingredients[0].default_serving_id).toBe("bag");

		const servingsCsv = formatIngredientServingsCSV(applied.servings);
		const ingredientsCsv = formatIngredientsCSV(applied.ingredients);
		const servingsReloaded = parseIngredientServingsCSV(servingsCsv);
		const ingredientsReloaded = parseIngredientsCSV(ingredientsCsv);

		expect(servingsReloaded[0]?.serving_id).toBe("bag");
		expect(ingredientsReloaded[0]?.default_serving_id).toBe("bag");
		expect(getDefaultPartUnit(ingredientsReloaded[0]!, servingsReloaded)).toBe("bag");
		expect(
			getAvailableServings(ingredientsReloaded[0]!, servingsReloaded).some(s => s.id === "bag")
		).toBe(true);
	});
});
