import { describe, expect, it } from "vitest";
import { formatLocalTimeHHmm } from "./meals-json";

describe("formatLocalTimeHHmm", () => {
	it("formats hours and minutes with zero padding", () => {
		expect(formatLocalTimeHHmm(new Date(2026, 4, 23, 9, 5))).toBe("09:05");
		expect(formatLocalTimeHHmm(new Date(2026, 4, 23, 14, 32))).toBe("14:32");
	});
});
