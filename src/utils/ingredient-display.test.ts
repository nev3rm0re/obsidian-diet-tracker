import { describe, it, expect } from "vitest";
import {
	formatIngredientIdAsLabel,
	getIngredientDisplayName,
	ingredientIdFromDisplayName,
} from "./ingredient-display";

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
