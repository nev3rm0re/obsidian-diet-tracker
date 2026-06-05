import { describe, expect, it } from "vitest";
import { migrateLegacyPartUnit } from "./part-unit-migration";
import type { IngredientServingRow } from "./ingredient-servings-csv";

const servings: IngredientServingRow[] = [
	{ ingredient: "heinz_baked_beans", serving_id: "can", label: "Can", amount: 415, base_unit: "g", is_default: true },
	{ ingredient: "apple_juice", serving_id: "glass", label: "Glass", amount: 250, base_unit: "ml", is_default: true },
	{ ingredient: "cola_can", serving_id: "can", label: "Can", amount: 330, base_unit: "ml", is_default: true },
	{ ingredient: "integral_bread", serving_id: "slice", label: "Slice", amount: 31.5, base_unit: "g", is_default: true },
	{ ingredient: "whey", serving_id: "scoop", label: "Scoop", amount: 1, base_unit: "g", is_default: true },
	{ ingredient: "egg_whole_large", serving_id: "large_egg", label: "Large", amount: 62, base_unit: "g", is_default: true },
];

describe("migrateLegacyPartUnit", () => {
	it("migrates heinz 1can_415g → can", () => {
		const part = migrateLegacyPartUnit(
			{ ingredient: "heinz_baked_beans", quantity: 1, unit: "1can_415g" },
			servings
		);
		expect(part.unit).toBe("can");
	});

	it("migrates apple juice 1glass_250ml → glass", () => {
		const part = migrateLegacyPartUnit(
			{ ingredient: "apple_juice", quantity: 2, unit: "1glass_250ml" },
			servings
		);
		expect(part.unit).toBe("glass");
	});

	it("migrates cola 1can_330ml and can_330 → can", () => {
		expect(
			migrateLegacyPartUnit({ ingredient: "cola_can", quantity: 1, unit: "1can_330ml" }, servings).unit
		).toBe("can");
		expect(
			migrateLegacyPartUnit({ ingredient: "cola_can", quantity: 1, unit: "can_330" }, servings).unit
		).toBe("can");
	});

	it("migrates 1scoop → scoop", () => {
		expect(
			migrateLegacyPartUnit({ ingredient: "whey", quantity: 1, unit: "1scoop" }, servings).unit
		).toBe("scoop");
	});

	it("migrates 1egg → large_egg", () => {
		expect(
			migrateLegacyPartUnit({ ingredient: "egg_whole_large", quantity: 4, unit: "1egg" }, servings).unit
		).toBe("large_egg");
	});

	it("keeps ml and 100ml unchanged", () => {
		const ml = migrateLegacyPartUnit(
			{ ingredient: "semidesnatada_milk_hacendado", quantity: 300, unit: "ml" },
			servings
		);
		expect(ml.unit).toBe("ml");
		const per100 = migrateLegacyPartUnit(
			{ ingredient: "semidesnatada_milk_hacendado", quantity: 300, unit: "100ml" },
			servings
		);
		expect(per100.unit).toBe("100ml");
	});

	it("keeps canonical serving ids", () => {
		expect(
			migrateLegacyPartUnit({ ingredient: "integral_bread", quantity: 2, unit: "slice" }, servings).unit
		).toBe("slice");
	});

	it("keeps can_500 when defined in servings", () => {
		const doradaServings = [
			...servings,
			{ ingredient: "dorada_especial", serving_id: "can", label: "Can", amount: 330, base_unit: "ml" as const, is_default: true },
			{ ingredient: "dorada_especial", serving_id: "can_500", label: "Big can", amount: 500, base_unit: "ml" as const, is_default: false },
		];
		expect(
			migrateLegacyPartUnit({ ingredient: "dorada_especial", quantity: 1, unit: "can_500" }, doradaServings).unit
		).toBe("can_500");
	});

	it("migrates casein 30g unit to scoop when serving row exists", () => {
		const caseinServings: IngredientServingRow[] = [
			{
				ingredient: "casein",
				serving_id: "scoop",
				label: "Scoop",
				amount: 30,
				base_unit: "g",
				is_default: true,
			},
		];
		expect(
			migrateLegacyPartUnit({ ingredient: "casein", quantity: 1, unit: "30g", plannedTotal: 120 }, caseinServings)
		).toEqual({
			ingredient: "casein",
			quantity: 1,
			unit: "scoop",
			plannedTotal: 1,
		});
	});

	it("casts qty 30 with 30g unit to 30 g when no serving match", () => {
		expect(
			migrateLegacyPartUnit({ ingredient: "brocolli", quantity: 30, unit: "30g" }, [])
		).toMatchObject({
			ingredient: "brocolli",
			quantity: 30,
			unit: "g",
		});
	});
});
