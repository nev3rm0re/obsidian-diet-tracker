import { describe, expect, it } from "vitest";
import {
	compareLoggedTimesOnDietDay,
	formatLoggedTimeOnDietDay,
	getDayRolloverMinutes,
	getEffectiveDietDate,
	shouldOfferPreviousDietDay,
	sortKeyForLoggedTimeOnDietDay,
	toLocalDateString,
} from "./diet-day";

function localDate(y: number, m: number, d: number, h = 12, min = 0): Date {
	return new Date(y, m - 1, d, h, min, 0, 0);
}

describe("getEffectiveDietDate", () => {
	const rollover = getDayRolloverMinutes("04:00");

	it("uses previous calendar day before 4:00 rollover", () => {
		const at1am = localDate(2026, 5, 31, 1, 0);
		expect(toLocalDateString(getEffectiveDietDate(at1am, rollover))).toBe("2026-05-30");
	});

	it("uses calendar day at or after rollover", () => {
		const at4am = localDate(2026, 5, 31, 4, 0);
		expect(toLocalDateString(getEffectiveDietDate(at4am, rollover))).toBe("2026-05-31");

		const atNoon = localDate(2026, 5, 31, 12, 0);
		expect(toLocalDateString(getEffectiveDietDate(atNoon, rollover))).toBe("2026-05-31");
	});

	it("uses calendar day when rollover is disabled", () => {
		const at1am = localDate(2026, 5, 31, 1, 0);
		expect(toLocalDateString(getEffectiveDietDate(at1am, null))).toBe("2026-05-31");
	});
});

describe("shouldOfferPreviousDietDay", () => {
	const rollover = getDayRolloverMinutes("04:00");

	it("is true when viewing calendar today at 1:00 with 4:00 rollover", () => {
		const now = localDate(2026, 5, 31, 1, 0);
		const viewed = localDate(2026, 5, 31, 0, 0);
		expect(shouldOfferPreviousDietDay(viewed, now, rollover)).toBe(true);
	});

	it("is false when already viewing the effective diet day", () => {
		const now = localDate(2026, 5, 31, 1, 0);
		const viewed = localDate(2026, 5, 30, 0, 0);
		expect(shouldOfferPreviousDietDay(viewed, now, rollover)).toBe(false);
	});
});

describe("logged time on diet day", () => {
	const rollover = getDayRolloverMinutes("04:00")!;

	it("formats post-midnight as +1", () => {
		expect(formatLoggedTimeOnDietDay("00:41", rollover)).toBe("00:41 +1");
		expect(formatLoggedTimeOnDietDay("22:30", rollover)).toBe("22:30");
	});

	it("sorts post-midnight after evening", () => {
		expect(sortKeyForLoggedTimeOnDietDay("23:30", rollover)).toBeLessThan(
			sortKeyForLoggedTimeOnDietDay("00:41", rollover)
		);
		expect(compareLoggedTimesOnDietDay("22:00", "00:20", rollover)).toBeLessThan(0);
		expect(compareLoggedTimesOnDietDay("00:20", "22:00", rollover)).toBeGreaterThan(0);
	});
});

describe("getDayRolloverMinutes", () => {
	it("treats 00:00 as disabled", () => {
		expect(getDayRolloverMinutes("00:00")).toBeNull();
	});

	it("parses 04:00", () => {
		expect(getDayRolloverMinutes("04:00")).toBe(240);
	});
});
