import { describe, expect, it } from "vitest";
import {
	buildWeekReviewFilePath,
	formatWeekReviewBasename,
	getISOWeekYearAndNumber,
	isoWeekForCalendarRow
} from "./week-review";

describe("week-review", () => {
	it("computes ISO week for mid-year date", () => {
		expect(getISOWeekYearAndNumber(new Date(2026, 4, 30))).toEqual({ isoYear: 2026, isoWeek: 22 });
	});

	it("formats default review basename", () => {
		expect(formatWeekReviewBasename("week-{YYYY}-W{WW}", 2026, 21)).toBe("week-2026-W21");
	});

	it("builds vault path", () => {
		expect(buildWeekReviewFilePath("Logs/Reviews", "week-{YYYY}-W{WW}", 2026, 21)).toBe(
			"Logs/Reviews/week-2026-W21"
		);
	});

	it("derives ISO week from calendar row with leading padding", () => {
		const row: (string | null)[] = [null, null, null, null, "2026-05-01", "2026-05-02", "2026-05-03"];
		expect(isoWeekForCalendarRow(row)).toEqual({ isoYear: 2026, isoWeek: 18 });
	});
});
