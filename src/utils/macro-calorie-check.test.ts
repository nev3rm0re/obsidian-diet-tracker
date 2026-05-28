import { describe, expect, it } from "vitest";
import { checkMacroCalories, parseOptionalMacroInput } from "./macro-calorie-check";

describe("checkMacroCalories", () => {
	it("does not warn when any macro is missing", () => {
		expect(checkMacroCalories({ kcal: 100, protein_g: 10, fat_g: null, carbs_g: 5 })).toEqual({
			complete: false,
			expectedKcal: null,
			ok: true,
			message: null,
		});
	});

	it("accepts macros that match the calorie formula", () => {
		const result = checkMacroCalories({
			kcal: 46,
			protein_g: 0.1,
			fat_g: 0,
			carbs_g: 11,
		});
		expect(result.ok).toBe(true);
		expect(result.message).toBeNull();
		expect(result.expectedKcal).toBeCloseTo(44.4, 1);
	});

	it("warns when kcal diverges from P/C/F formula", () => {
		const result = checkMacroCalories({
			kcal: 100,
			protein_g: 10,
			fat_g: 5,
			carbs_g: 10,
		});
		expect(result.complete).toBe(true);
		expect(result.ok).toBe(false);
		expect(result.expectedKcal).toBe(125);
		expect(result.message).toContain("125");
	});

	it("validates when kcal, P, F, C are filled — fiber not required", () => {
		const result = checkMacroCalories({
			kcal: 100,
			protein_g: 10,
			fat_g: 0,
			carbs_g: 10,
		});
		expect(result.complete).toBe(true);
		expect(result.ok).toBe(false);
		expect(result.expectedKcal).toBe(80);
	});

	it("treats zero as a filled macro value", () => {
		expect(parseOptionalMacroInput("0")).toBe(0);
		expect(parseOptionalMacroInput("")).toBeNull();
	});
});
