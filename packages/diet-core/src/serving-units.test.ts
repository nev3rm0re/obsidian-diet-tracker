import { describe, expect, it } from "vitest";
import {
	calculateServingMacroMultiplier,
	formatBaseEquivalent,
	getGlobalServing,
	getServingsForIngredient,
	normalizeMacrosToStandardBase,
	NUTRITION_STANDARD_AMOUNT,
	parseLegacyUnit,
	resolveServing,
	toBaseQuantity,
} from "./serving-units";
import { servingRowToDefinition } from "./ingredient-servings-csv";

describe("normalizeMacrosToStandardBase", () => {
	it("normalizes Red Bull macros from 250 ml can to per 100 ml", () => {
		const perCan = {
			kcal: 115,
			protein_g: 0.25,
			fat_g: 0,
			carbs_g: 27.5,
			fiber_g: 0,
		};

		const normalized = normalizeMacrosToStandardBase(perCan, 250);

		expect(normalized.kcal).toBeCloseTo(46, 1);
		expect(normalized.carbs_g).toBeCloseTo(11, 1);
	});

	it("leaves macros unchanged when reference is already 100 ml", () => {
		const per100ml = {
			kcal: 46,
			protein_g: 0.1,
			fat_g: 0,
			carbs_g: 11,
			fiber_g: 0,
		};

		const normalized = normalizeMacrosToStandardBase(per100ml, 100);
		expect(normalized.kcal).toBe(46);
	});

	it("normalizes rice pouch macros (167 g) to per 100 g", () => {
		const perPouch = {
			kcal: 211,
			protein_g: 4.5,
			fat_g: 0.5,
			carbs_g: 47,
			fiber_g: 0.7,
		};

		const normalized = normalizeMacrosToStandardBase(perPouch, 167);
		expect(normalized.kcal).toBeCloseTo(126.3, 1);
	});
});

describe("global vs custom servings", () => {
	const arrozCustom = servingRowToDefinition({
		ingredient: "arroz_ultracongelado_hacendado",
		serving_id: "pouch",
		label: "pouch",
		amount: 167,
		base_unit: "g",
		is_default: true,
	});

	it("reuses global g without duplicating per ingredient", () => {
		const servings = getServingsForIngredient("g", [arrozCustom]);
		expect(servings.map(s => s.id)).toEqual(["pouch", "g"]);
		expect(servings.find(s => s.id === "g")?.global).toBe(true);
	});

	it("shows base equivalent when logging pouches", () => {
		expect(formatBaseEquivalent(2, arrozCustom)).toBe("334 g");
	});

	it("calculates macro multiplier from pouches using normalized per-100g macros", () => {
		const normalizedKcalPer100g = 126.3;
		const multiplier = calculateServingMacroMultiplier(2, arrozCustom, NUTRITION_STANDARD_AMOUNT);
		expect(multiplier * normalizedKcalPer100g).toBeCloseTo(421.4, 0);
	});
});

describe("Red Bull serving sizes", () => {
	const smallCan = servingRowToDefinition({
		ingredient: "red_bull",
		serving_id: "small_can",
		label: "Small can (250 ml)",
		amount: 250,
		base_unit: "ml",
		is_default: true,
	});

	const largeCan = servingRowToDefinition({
		ingredient: "red_bull",
		serving_id: "can_330",
		label: "Can (330 ml)",
		amount: 330,
		base_unit: "ml",
		is_default: false,
	});

	const kcalPer100ml = 46;

	it("logs 1 small can using stored per-100ml macros", () => {
		const mult = calculateServingMacroMultiplier(1, smallCan);
		expect(mult * kcalPer100ml).toBeCloseTo(115, 0);
	});

	it("logs 1 large can without re-entering nutrition", () => {
		const mult = calculateServingMacroMultiplier(1, largeCan);
		expect(mult * kcalPer100ml).toBeCloseTo(151.8, 0);
	});

	it("resolves default serving for ingredient", () => {
		const resolved = resolveServing("ml", [smallCan, largeCan], undefined, "small_can");
		expect(resolved.id).toBe("small_can");
	});

	it("falls back to global ml when no custom default", () => {
		const resolved = resolveServing("ml", [], undefined);
		expect(resolved.id).toBe("ml");
		expect(getGlobalServing("ml").global).toBe(true);
	});
});

describe("parseLegacyUnit", () => {
	it("parses 100g", () => {
		expect(parseLegacyUnit("100g")).toEqual({ referenceAmount: 100, baseUnit: "g" });
	});

	it("parses 1pouch_167g", () => {
		expect(parseLegacyUnit("1pouch_167g")).toEqual({ referenceAmount: 167, baseUnit: "g" });
	});

	it("parses 1glass_250ml", () => {
		expect(parseLegacyUnit("1glass_250ml")).toEqual({ referenceAmount: 250, baseUnit: "ml" });
	});
});

describe("toBaseQuantity", () => {
	it("converts ml servings to base ml", () => {
		const glass = servingRowToDefinition({
			ingredient: "apple_juice",
			serving_id: "glass",
			label: "glass",
			amount: 250,
			base_unit: "ml",
			is_default: true,
		});
		expect(toBaseQuantity(1, glass)).toEqual({ amount: 250, unit: "ml" });
	});
});
