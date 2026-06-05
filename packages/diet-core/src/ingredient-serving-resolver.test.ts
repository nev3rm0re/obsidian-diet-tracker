import { describe, expect, it } from "vitest";
import type { Ingredient } from "./ingredients-csv";
import {
	getDefaultPartUnit,
	getNutritionReference,
	legacyUnitToServingRow,
	migrateLegacyServings,
	resolvePartServing,
} from "./ingredient-serving-resolver";
import { calculatePartMultiplier } from "./part-unit-control";

const brocolli: Ingredient = {
	ingredient: "brocolli",
	unit: "100g",
	kcal: 29,
	protein_g: 3,
	fat_g: 0.4,
	carbs_g: 1.8,
	fiber_g: 3,
	notes: "",
	skip_use_first: false,
};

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

const redBull: Ingredient = {
	ingredient: "red_bull",
	unit: "100ml",
	kcal: 46,
	protein_g: 0.1,
	fat_g: 0,
	carbs_g: 11,
	fiber_g: 0,
	notes: "",
	skip_use_first: false,
	nutrition_base: "ml",
	nutrition_per: 100,
	default_serving_id: "small_can",
};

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
	default_serving_id: "jarra",
	abv_pct: 4.7,
};

const doradaServings = [
	{
		ingredient: "dorada_beer",
		serving_id: "jarra",
		label: "Jarra",
		amount: 500,
		base_unit: "ml" as const,
		is_default: true,
	},
];

describe("legacyUnitToServingRow", () => {
	it("returns null for standard 100g", () => {
		expect(legacyUnitToServingRow(brocolli)).toBeNull();
	});

	it("creates pouch serving from legacy arroz unit", () => {
		const row = legacyUnitToServingRow(arroz);
		expect(row?.serving_id).toBe("pouch");
		expect(row?.amount).toBe(167);
		expect(row?.base_unit).toBe("g");
	});
});

describe("resolvePartServing", () => {
	it("defaults broccoli to g when unit empty", () => {
		const serving = resolvePartServing(
			{ ingredient: "brocolli", quantity: 200, unit: "" },
			brocolli,
			[]
		);
		expect(serving.id).toBe("g");
	});

	it("resolves arroz empty unit to pouch from legacy", () => {
		const serving = resolvePartServing(
			{ ingredient: arroz.ingredient, quantity: 2, unit: "" },
			arroz,
			[]
		);
		expect(serving.id).toBe("pouch");
	});

	it("maps legacy full unit string on apple juice parts", () => {
		const juice: Ingredient = {
			...brocolli,
			ingredient: "apple_juice",
			unit: "1glass_250ml",
			kcal: 110,
		};
		const serving = resolvePartServing(
			{ ingredient: "apple_juice", quantity: 1, unit: "1glass_250ml" },
			juice,
			[]
		);
		expect(serving.id).toBe("glass");
		expect(serving.amount).toBe(250);
	});
});

describe("calculatePartMultiplier with legacy ingredients", () => {
	it("computes broccoli 200g", () => {
		const mult = calculatePartMultiplier(
			{ ingredient: "brocolli", quantity: 200, unit: "g" },
			brocolli,
			[]
		);
		expect(mult).toBe(2);
		expect((brocolli.kcal ?? 0) * mult).toBe(58);
	});

	it("computes arroz 2 pouches", () => {
		const mult = calculatePartMultiplier(
			{ ingredient: arroz.ingredient, quantity: 2, unit: "pouch" },
			arroz,
			[]
		);
		expect(mult).toBe(2);
		expect((arroz.kcal ?? 0) * mult).toBe(422);
	});

	it("computes red bull 330ml can from normalized macros", () => {
		const rows = [
			{
				ingredient: "red_bull",
				serving_id: "can_330",
				label: "Can (330 ml)",
				amount: 330,
				base_unit: "ml" as const,
				is_default: false,
			},
		];
		const mult = calculatePartMultiplier(
			{ ingredient: "red_bull", quantity: 1, unit: "can_330" },
			redBull,
			rows
		);
		expect((redBull.kcal ?? 0) * mult).toBeCloseTo(151.8, 0);
	});

	it("treats 100ml unit quantity as raw ml, not default jarra servings", () => {
		const mult = calculatePartMultiplier(
			{ ingredient: "dorada_beer", quantity: 500, unit: "100ml" },
			doradaBeer,
			doradaServings
		);
		expect(mult).toBe(5);
		expect((doradaBeer.kcal ?? 0) * mult).toBe(210);
	});

	it("treats 100ml unit 330 as one small can volume", () => {
		const mult = calculatePartMultiplier(
			{ ingredient: "dorada_beer", quantity: 330, unit: "100ml" },
			doradaBeer,
			doradaServings
		);
		expect((doradaBeer.kcal ?? 0) * mult).toBeCloseTo(138.6, 0);
	});

	it("treats 100g unit quantity as raw grams for solids", () => {
		const mult = calculatePartMultiplier(
			{ ingredient: "brocolli", quantity: 125, unit: "100g" },
			brocolli,
			[]
		);
		expect(mult).toBe(1.25);
		expect((brocolli.kcal ?? 0) * mult).toBeCloseTo(36.25, 1);
	});
});

describe("migrateLegacyServings", () => {
	it("adds rows for non-standard legacy units only once", () => {
		const first = migrateLegacyServings([arroz, brocolli], []);
		expect(first.changed).toBe(true);
		expect(first.rows).toHaveLength(1);
		expect(first.rows[0].serving_id).toBe("pouch");

		const second = migrateLegacyServings([arroz, brocolli], first.rows);
		expect(second.changed).toBe(false);
		expect(second.rows).toHaveLength(1);
	});
});

describe("getDefaultPartUnit", () => {
	it("returns g for broccoli", () => {
		expect(getDefaultPartUnit(brocolli, [])).toBe("g");
	});

	it("returns pouch for arroz via legacy inference", () => {
		expect(getDefaultPartUnit(arroz, [])).toBe("pouch");
	});
});

describe("getNutritionReference", () => {
	it("uses explicit nutrition fields when present", () => {
		expect(getNutritionReference(redBull)).toEqual({ per: 100, base: "ml" });
	});

	it("parses legacy arroz reference as 167g", () => {
		expect(getNutritionReference(arroz)).toEqual({ per: 167, base: "g" });
	});
});
