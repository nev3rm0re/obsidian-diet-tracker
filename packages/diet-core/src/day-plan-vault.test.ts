import { describe, expect, it } from "vitest";
import {
	calendarMonthGrid,
	dayPlanDatesInMonth,
	getDayPlanFilePath,
	parseDayPlanDateFromPath
} from "./day-plan-vault";

describe("day-plan-vault", () => {
	it("builds day plan path", () => {
		expect(getDayPlanFilePath("Diet/days", "2026-05-30")).toBe("Diet/days/2026-05-30.json");
	});

	it("parses date from vault path", () => {
		expect(parseDayPlanDateFromPath("Diet/days/2026-05-30.json", "Diet/days")).toBe("2026-05-30");
		expect(parseDayPlanDateFromPath("Diet/days/note.md", "Diet/days")).toBeNull();
	});

	it("collects dates in month", () => {
		const paths = [
			"Diet/days/2026-05-01.json",
			"Diet/days/2026-05-30.json",
			"Diet/days/2026-06-01.json",
			"other/2026-05-15.json"
		];
		const may = dayPlanDatesInMonth(paths, "Diet/days", 2026, 4);
		expect(may).toEqual(new Set(["2026-05-01", "2026-05-30"]));
	});

	it("builds Monday-first month grid", () => {
		const weeks = calendarMonthGrid(2026, 4);
		expect(weeks[0][0]).toBeNull();
		expect(weeks[0][4]).toBe("2026-05-01");
		expect(weeks[weeks.length - 1]).toContain("2026-05-31");
	});
});
