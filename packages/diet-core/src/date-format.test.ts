import { describe, expect, it } from "vitest";
import { formatHumanDate } from "./date-format";

describe("formatHumanDate", () => {
	it("formats date with ordinal and weekday", () => {
		expect(formatHumanDate("2026-05-25")).toBe("May 25th 2026, Monday");
	});
});
