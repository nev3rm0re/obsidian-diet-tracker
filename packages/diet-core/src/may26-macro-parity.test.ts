import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { describe, expect, it } from "vitest";
import {
	parseDayPlan,
	parseIngredientsCSV,
	parseIngredientServingsCSV,
	calculateDayTotals,
	buildDayPlanDetail,
} from "./index";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

function loadFixtures() {
	const plan = parseDayPlan(readFileSync(join(FIXTURES, "2026-05-26.json"), "utf-8"));
	const ingredients = parseIngredientsCSV(readFileSync(join(FIXTURES, "ingredients.csv"), "utf-8"));
	const servingRows = parseIngredientServingsCSV(
		readFileSync(join(FIXTURES, "ingredient-servings.csv"), "utf-8")
	);
	return { plan, ingredients, servingRows };
}

describe("May 26 2026 macro parity (serving-aware)", () => {
	it("eaten kcal matches plugin-scale totals (~4600)", () => {
		const { plan, ingredients, servingRows } = loadFixtures();
		const { eaten } = calculateDayTotals(plan, ingredients, servingRows);

		expect(Math.round(eaten.kcal)).toBeGreaterThanOrEqual(4550);
		expect(Math.round(eaten.kcal)).toBeLessThanOrEqual(4650);
	});

	it("buildDayPlanDetail totals.eatenNumbers match calculateDayTotals", () => {
		const { plan, ingredients, servingRows } = loadFixtures();
		const detail = buildDayPlanDetail(plan, ingredients, [], servingRows);
		const { eaten } = calculateDayTotals(plan, ingredients, servingRows);

		expect(detail.totals.eatenNumbers.kcal).toBe(Math.round(eaten.kcal));
	});

	it("without servings CSV, kcal is materially lower (MCP bug guard)", () => {
		const { plan, ingredients, servingRows } = loadFixtures();
		const withServings = calculateDayTotals(plan, ingredients, servingRows).eaten.kcal;
		const withoutServings = calculateDayTotals(plan, ingredients, []).eaten.kcal;

		expect(withServings).toBeGreaterThan(withoutServings + 500);
	});
});
