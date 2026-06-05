import { describe, expect, it } from "vitest";
import { buildPeriodReport, collectLoggedIngredientUsage, partToIngredientAggregate } from "./period-report";
import type { DayPlan } from "./meals-json";
import type { Ingredient } from "./ingredients-csv";
import type { WeightEntry } from "./csv";

const egg: Ingredient = {
	ingredient: "egg_whole_large",
	display_name: "Egg",
	unit: "100g",
	kcal: 140,
	protein_g: 12,
	fat_g: 10,
	carbs_g: 1,
	fiber_g: 0,
	notes: "",
	skip_use_first: false,
	nutrition_base: "g",
	nutrition_per: 100,
};

const milk: Ingredient = {
	ingredient: "semidesnatada_milk_hacendado",
	display_name: "Semi-milk",
	unit: "100ml",
	kcal: 47,
	protein_g: 3.2,
	fat_g: 1.5,
	carbs_g: 4.8,
	fiber_g: 0,
	notes: "",
	skip_use_first: false,
	nutrition_base: "ml",
	nutrition_per: 100,
	default_serving_id: "ml",
};

function planWithLoggedEggs(date: string, count: number): DayPlan {
	return {
		date,
		dayType: "rest",
		slots: [
			{
				id: "1",
				name: "Breakfast",
				status: "logged",
				loggedAt: "10:00",
				entries: [
					{
						id: "e1",
						type: "ingredient",
						name: "Eggs",
						show: true,
						parts: [{ ingredient: "egg_whole_large", quantity: count, unit: "1egg" }],
					},
				],
			},
		],
	};
}

describe("collectLoggedIngredientUsage", () => {
	it("ignores planned slots", () => {
		const plan: DayPlan = {
			date: "2026-05-20",
			dayType: "rest",
			slots: [
				{
					id: "1",
					name: "Breakfast",
					status: "planned",
					entries: [
						{
							id: "e1",
							type: "ingredient",
							name: "Eggs",
							show: true,
							parts: [{ ingredient: "egg_whole_large", quantity: 4, unit: "1egg" }],
						},
					],
				},
			],
		};
		const { macros } = collectLoggedIngredientUsage(plan, [egg]);
		expect(macros.kcal).toBe(0);
	});
});

describe("buildPeriodReport", () => {
	it("aggregates kcal and weight delta across days", () => {
		const plans = new Map<string, DayPlan | null>([
			["2026-05-20", planWithLoggedEggs("2026-05-20", 2)],
			["2026-05-21", planWithLoggedEggs("2026-05-21", 2)],
		]);
		const weights: WeightEntry[] = [
			{ date: "2026-05-20", weight_kg: 85.0, time: "protocol", notes: "" },
			{ date: "2026-05-21", weight_kg: 85.2, time: "protocol", notes: "" },
		];

		const report = buildPeriodReport("2026-05-20", "2026-05-21", plans, weights, [egg]);

		expect(report.days).toHaveLength(2);
		expect(report.totalEaten.kcal).toBeGreaterThan(0);
		expect(report.weightStartKg).toBe(85.0);
		expect(report.weightEndKg).toBe(85.2);
		expect(report.weightDeltaKg).toBeCloseTo(0.2);
		expect(report.impliedKcalForDelta).toBeCloseTo(0.2 * 7700);
		expect(report.ingredients.length).toBeGreaterThan(0);
		expect(report.ingredients[0].displayName).toBe("Egg");
	});

	it("combines milk logged as 100ml and ml into one volume line", () => {
		const plan: DayPlan = {
			date: "2026-05-26",
			dayType: "rest",
			slots: [
				{
					id: "1",
					name: "Shake",
					status: "logged",
					loggedAt: "10:00",
					entries: [
						{
							id: "e1",
							type: "ingredient",
							name: "Shake",
							show: true,
							parts: [
								{ ingredient: "semidesnatada_milk_hacendado", quantity: 300, unit: "100ml" },
								{ ingredient: "semidesnatada_milk_hacendado", quantity: 200, unit: "ml" },
							],
						},
					],
				},
			],
		};
		const plans = new Map<string, DayPlan | null>([["2026-05-26", plan]]);
		const report = buildPeriodReport("2026-05-26", "2026-05-26", plans, [], [milk]);

		expect(report.ingredients).toHaveLength(1);
		expect(report.ingredients[0].displayName).toBe("Semi-milk");
		expect(report.ingredients[0].quantityLabel).toBe("500 ml");
		expect(report.ingredients[0].kcal).toBeCloseTo(235, 0);
	});
});

describe("partToIngredientAggregate", () => {
	it("maps legacy 100ml quantity to ml base amount", () => {
		const { row } = partToIngredientAggregate(
			{ ingredient: "semidesnatada_milk_hacendado", quantity: 300, unit: "100ml" },
			{ kcal: 141, protein: 9.6, fat: 4.5, carbs: 14.4 },
			[milk],
			[]
		);
		expect(row.baseUnit).toBe("ml");
		expect(row.baseAmount).toBe(300);
	});
});
