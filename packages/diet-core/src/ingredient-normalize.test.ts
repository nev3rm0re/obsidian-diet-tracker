import { describe, expect, it } from "vitest";
import { parseIngredientsCSV } from "./ingredients-csv";
import { normalizeIngredient } from "./ingredient-normalize";

function parseLine(line: string) {
	const rows = parseIngredientsCSV(`ingredient,unit,kcal,protein_g,fat_g,carbs_g,fiber_g,notes,skip_use_first,nutrition_base,nutrition_per,default_serving_id,abv_pct,display_name\n${line}`);
	return rows[0];
}

describe("normalizeIngredient", () => {
	it("fixes dorada_especial misaligned columns", () => {
		const raw = [
			"dorada_especial", "100ml", "48", "0.5", "0", "3.6",
			"", "", "", "", "", "",
			"can", "5.7", "Dorada Especial",
		];
		const parsed = {
			ingredient: "dorada_especial",
			unit: "100ml",
			kcal: 48,
			protein_g: 0.5,
			fat_g: 0,
			carbs_g: 3.6,
			fiber_g: null,
			notes: "",
			skip_use_first: false,
			abv_pct: null,
			display_name: "5.7",
		};
		const normalized = normalizeIngredient(parsed, raw);

		expect(normalized.abv_pct).toBe(5.7);
		expect(normalized.display_name).toBe("Dorada Especial");
		expect(normalized.default_serving_id).toBe("can");
		expect(normalized.nutrition_base).toBe("ml");
		expect(normalized.unit).toBe("100ml");
	});

	it("keeps dorada_beer ABV when columns are aligned", () => {
		const line = "dorada_beer,100ml,42,0.4,0,3.5,0,Canarian lager 4.7% ABV,,,,,4.7,Dorada";
		const parsed = parseLine(line);

		expect(parsed.abv_pct).toBe(4.7);
		expect(parsed.display_name).toBe("Dorada");
		expect(parsed.nutrition_base).toBe("ml");
	});

	it("preserves explicit nutrition_base on estrella_damm even when unit says g", () => {
		const line = "estrella_damm,100g,50,0.4,0,4.2,0,,,g,100,small_bottle,,Estrella Damm";
		const parsed = parseLine(line);
		const normalized = normalizeIngredient(parsed, line.split(","));

		expect(normalized.nutrition_base).toBe("g");
		expect(normalized.default_serving_id).toBe("small_bottle");
		expect(normalized.abv_pct).toBeNull();
	});
});

describe("parseIngredientsCSV normalization", () => {
	it("normalizes vault rows on load", () => {
		const csv = `ingredient,unit,kcal,protein_g,fat_g,carbs_g,fiber_g,notes,skip_use_first,nutrition_base,nutrition_per,default_serving_id,abv_pct,display_name
dorada_especial,100ml,48,0.5,0,3.6,,,,,,can,5.7,Dorada Especial`;

		const rows = parseIngredientsCSV(csv);
		expect(rows).toHaveLength(1);
		expect(rows[0].abv_pct).toBe(5.7);
		expect(rows[0].display_name).toBe("Dorada Especial");
	});
});
