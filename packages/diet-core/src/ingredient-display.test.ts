import { describe, it, expect } from "vitest";
import {
	formatIngredientIdAsLabel,
	formatPartDisplayLine,
	getIngredientDisplayName,
	ingredientIdFromDisplayName,
	resolveIngredientDisplayName,
	resolveLoggedSlotDisplayName,
	resolveSlotEntryDisplayName,
	resolveStoredNameAsDisplayName,
} from "./ingredient-display";
import type { IngredientServingRow } from "./ingredient-servings-csv";
import type { Ingredient } from "./ingredients-csv";

describe("getIngredientDisplayName", () => {
	it("prefers display_name when set", () => {
		expect(getIngredientDisplayName({
			ingredient: "dorada_beer",
			display_name: "Dorada Beer",
		})).toBe("Dorada Beer");
	});

	it("falls back to formatted id", () => {
		expect(getIngredientDisplayName({ ingredient: "dorada_beer" })).toBe("dorada beer");
	});
});

describe("ingredientIdFromDisplayName", () => {
	it("normalizes to snake_case id", () => {
		expect(ingredientIdFromDisplayName("Dorada Beer")).toBe("dorada_beer");
	});
});

describe("formatIngredientIdAsLabel", () => {
	it("replaces underscores with spaces", () => {
		expect(formatIngredientIdAsLabel("greek_yogurt_light")).toBe("greek yogurt light");
	});
});

const db: Ingredient[] = [
	{ ingredient: "dorada_beer", display_name: "Dorada Beer", unit: "100ml", kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0, fiber_g: 0, notes: "", skip_use_first: false },
	{ ingredient: "banana", display_name: "Banana", unit: "100g", kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0, fiber_g: 0, notes: "", skip_use_first: false },
	{
		ingredient: "dorada_especial",
		display_name: "Dorada Especial",
		unit: "100ml",
		nutrition_base: "ml",
		nutrition_per: 100,
		kcal: 48,
		protein_g: 0.5,
		fat_g: 0,
		carbs_g: 3.6,
		fiber_g: null,
		notes: "",
		skip_use_first: false,
	},
];

const servings: IngredientServingRow[] = [
	{
		ingredient: "dorada_especial",
		serving_id: "can_500",
		label: "Big can (0.5l)",
		amount: 500,
		base_unit: "ml",
		is_default: false,
	},
];

describe("resolveIngredientDisplayName", () => {
	it("uses display_name from database", () => {
		expect(resolveIngredientDisplayName("dorada_beer", db)).toBe("Dorada Beer");
	});

	it("falls back to formatted id when unknown", () => {
		expect(resolveIngredientDisplayName("unknown_food", db)).toBe("unknown food");
	});
});

describe("resolveSlotEntryDisplayName", () => {
	it("keeps hand-entered meal names", () => {
		expect(resolveSlotEntryDisplayName({
			type: "meal",
			name: "Breakfast w/ toasts",
			parts: [],
		}, db)).toBe("Breakfast w/ toasts");
	});

	it("keeps hand-entered ingredient entry names", () => {
		expect(resolveSlotEntryDisplayName({
			type: "ingredient",
			name: "Night beer",
			parts: [{ ingredient: "dorada_especial", quantity: 1, unit: "can_500" }],
		}, db)).toBe("Night beer");
	});

	it("upgrades raw ingredient ids in entry names", () => {
		expect(resolveSlotEntryDisplayName({
			type: "ingredient",
			name: "dorada_especial",
			parts: [{ ingredient: "dorada_especial", quantity: 1, unit: "can_500" }],
		}, db)).toBe("Dorada Especial");
	});
});

describe("formatPartDisplayLine", () => {
	it("uses serving labels in part rows, not titles", () => {
		expect(formatPartDisplayLine(
			{ ingredient: "dorada_especial", quantity: 1, unit: "can_500" },
			db,
			servings
		)).toBe("1 Big can (0.5l) Dorada Especial");
	});
});

describe("resolveLoggedSlotDisplayName", () => {
	it("uses slot name even when multiple entries were merged", () => {
		expect(resolveLoggedSlotDisplayName({
			name: "Night beer",
			entries: [
				{
					id: "1",
					type: "ingredient",
					name: "dorada especial",
					show: true,
					parts: [{ ingredient: "dorada_especial", quantity: 1, unit: "can" }],
				},
				{
					id: "2",
					type: "ingredient",
					name: "chicken breast raw hacendado",
					show: true,
					parts: [{ ingredient: "chicken_breast_raw_hacendado", quantity: 130, unit: "g" }],
				},
			],
		}, db)).toBe("Night beer");
	});

	it("does not expand slot title into part contents", () => {
		expect(resolveLoggedSlotDisplayName({
			name: "dorada especial",
			entries: [{
				id: "1",
				type: "ingredient",
				name: "dorada especial",
				show: true,
				parts: [{ ingredient: "dorada_especial", quantity: 1, unit: "can_500" }],
			}],
		}, db)).toBe("dorada especial");
	});
});

describe("resolveStoredNameAsDisplayName", () => {
	it("resolves raw ingredient ids", () => {
		expect(resolveStoredNameAsDisplayName("dorada_beer", db)).toBe("Dorada Beer");
	});

	it("keeps hand-entered labels that are not exact ids", () => {
		expect(resolveStoredNameAsDisplayName("dorada especial", db)).toBe("dorada especial");
	});
});
