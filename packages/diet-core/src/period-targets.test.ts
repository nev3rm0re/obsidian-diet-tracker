import { describe, expect, it } from "vitest";
import { shiftIsoWeekRange, isoWeekRangeContaining } from "./date-range";
import { buildPeriodTargetsSummary } from "./period-targets";
import type { TargetPhase } from "./targets-csv";
import type { DayPlan } from "./meals-json";

describe("shiftIsoWeekRange", () => {
	it("shifts by one week", () => {
		expect(shiftIsoWeekRange("2026-05-19", -1)).toEqual({ start: "2026-05-11", end: "2026-05-17" });
		expect(shiftIsoWeekRange("2026-05-19", 1)).toEqual({ start: "2026-05-25", end: "2026-05-31" });
	});

	it("normalizes to Mon–Sun from any date in week", () => {
		expect(isoWeekRangeContaining("2026-05-21")).toEqual({ start: "2026-05-18", end: "2026-05-24" });
	});
});

describe("buildPeriodTargetsSummary", () => {
	const phases: TargetPhase[] = [
		{
			startDate: "2026-01-01",
			endDate: null,
			phase: "Recomp",
			dayType: "rest",
			targets: {
				kcal: { min: 3300, max: 3300 },
				protein: { min: 160, max: 200 },
				fat: { min: 75, max: 100 },
				carbs: { min: 410, max: 460 },
				fiber: { min: 35, max: 45 },
			},
		},
		{
			startDate: "2026-01-01",
			endDate: null,
			phase: "Recomp",
			dayType: "training",
			targets: {
				kcal: { min: 3800, max: 3800 },
				protein: { min: 170, max: 200 },
				fat: { min: 75, max: 100 },
				carbs: { min: 540, max: 590 },
				fiber: { min: 35, max: 45 },
			},
		},
	];

	it("sums rest and training day targets across the week", () => {
		const plans = new Map<string, DayPlan | null>([
			["2026-05-19", { date: "2026-05-19", dayType: "rest", slots: [] }],
			["2026-05-20", { date: "2026-05-20", dayType: "training", slots: [] }],
		]);
		const summary = buildPeriodTargetsSummary("2026-05-19", "2026-05-20", plans, phases);
		expect(summary?.phase).toBe("Recomp");
		expect(summary?.restDays).toBe(1);
		expect(summary?.trainingDays).toBe(1);
		expect(summary?.weeklyKcalMin).toBe(3300 + 3800);
	});
});
