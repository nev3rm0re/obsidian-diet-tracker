import { describe, expect, it } from "vitest";
import { buildKcalDayChartModel, kcalToChartPercent } from "./kcal-day-chart";

describe("buildKcalDayChartModel", () => {
	it("scales to fit eaten, planned, and target ceiling", () => {
		const model = buildKcalDayChartModel(850, 2750, { min: 3400, max: 3700 });
		expect(model.scaleMax).toBe(3700);
		expect(kcalToChartPercent(850, model.scaleMax)).toBeCloseTo(23.0, 0);
		expect(kcalToChartPercent(2750, model.scaleMax)).toBeCloseTo(74.3, 0);
	});

	it("uses eaten+planned when above target max", () => {
		const model = buildKcalDayChartModel(2000, 2500, { min: 3400, max: 3700 });
		expect(model.scaleMax).toBe(4500);
	});
});
