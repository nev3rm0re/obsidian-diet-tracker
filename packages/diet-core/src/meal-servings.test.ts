import { describe, expect, it } from "vitest";
import { createMealPart, createSlotEntry, scaleMealParts, type MealPart } from "./meals-json";
import { getEntryServings, parseServingsValue, setEntryServings } from "./meal-servings";

describe("meal-servings", () => {
	const honeyToastParts: MealPart[] = [
		createMealPart("bread_slice", 1, "slice"),
		createMealPart("honey", 15, "g")
	];

	it("parses servings input", () => {
		expect(parseServingsValue("4")).toBe(4);
		expect(parseServingsValue(" 2.5 ")).toBe(2.5);
		expect(parseServingsValue("0")).toBeNull();
	});

	it("scales parts for count", () => {
		const scaled = scaleMealParts(honeyToastParts, 4);
		expect(scaled[0].quantity).toBe(4);
		expect(scaled[1].quantity).toBe(60);
		expect(scaled[1].plannedTotal).toBe(60);
	});

	it("sets servings without mutating part quantities", () => {
		const entry = createSlotEntry("meal", "Honey Toast", scaleMealParts(honeyToastParts, 1));
		entry.servings = 1;
		setEntryServings(entry, 4);
		expect(getEntryServings(entry)).toBe(4);
		expect(entry.parts[0].quantity).toBe(1);
		expect(entry.parts[1].quantity).toBe(15);
	});
});
