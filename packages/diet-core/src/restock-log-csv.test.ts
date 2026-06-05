import { describe, expect, it } from "vitest";
import {
	formatRestockLogCSV,
	formatRestockWhen,
	parseRestockLogCSV,
	sortRestockNewestFirst,
	toLocalDateTimeString,
	type RestockEntry,
} from "./restock-log-csv";

describe("parseRestockLogCSV / formatRestockLogCSV", () => {
	it("round-trips restock entries", () => {
		const entries: RestockEntry[] = [
			{
				id: "restock-1",
				ingredient_id: "tuna_olive_oil",
				quantity: 6,
				unit: "can",
				restocked_at: "2026-05-23T14:30:00",
				lot_id: "lot-abc",
				notes: "",
			},
		];

		const parsed = parseRestockLogCSV(formatRestockLogCSV(entries));
		expect(parsed).toHaveLength(1);
		expect(parsed[0]).toMatchObject(entries[0]);
	});
});

describe("toLocalDateTimeString", () => {
	it("formats local datetime without timezone suffix", () => {
		const d = new Date(2026, 4, 23, 9, 5, 7);
		expect(toLocalDateTimeString(d)).toBe("2026-05-23T09:05:07");
	});
});

describe("formatRestockWhen", () => {
	it("formats ISO local datetime for display", () => {
		expect(formatRestockWhen("2026-05-23T14:30:00")).toBe("2026-05-23 14:30");
	});
});

describe("sortRestockNewestFirst", () => {
	it("orders by restocked_at descending", () => {
		const sorted = sortRestockNewestFirst([
			{
				id: "a",
				ingredient_id: "x",
				quantity: 1,
				unit: "can",
				restocked_at: "2026-05-20T10:00:00",
				lot_id: "",
				notes: "",
			},
			{
				id: "b",
				ingredient_id: "x",
				quantity: 1,
				unit: "can",
				restocked_at: "2026-05-23T10:00:00",
				lot_id: "",
				notes: "",
			},
		]);
		expect(sorted[0].id).toBe("b");
	});
});
