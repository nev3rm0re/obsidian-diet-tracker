import { describe, expect, it } from "vitest";
import {
	formatShoppingListCSV,
	generateShoppingId,
	mergeShoppingListItem,
	parseShoppingListCSV,
	type ShoppingListItem,
} from "./shopping-list-csv";

describe("parseShoppingListCSV / formatShoppingListCSV", () => {
	it("round-trips shopping list rows", () => {
		const items: ShoppingListItem[] = [
			{
				id: "shop-1",
				ingredient_id: "tuna_olive_oil",
				quantity: 6,
				unit: "can",
				added_date: "2026-05-20",
				notes: "six-pack",
			},
		];

		const parsed = parseShoppingListCSV(formatShoppingListCSV(items));
		expect(parsed).toHaveLength(1);
		expect(parsed[0]).toMatchObject({
			id: "shop-1",
			ingredient_id: "tuna_olive_oil",
			quantity: 6,
			unit: "can",
			added_date: "2026-05-20",
			notes: "six-pack",
		});
	});

	it("escapes notes with commas", () => {
		const csv = formatShoppingListCSV([
			{
				id: "shop-2",
				ingredient_id: "egg_whole_large",
				quantity: 1,
				unit: "large",
				added_date: "2026-05-21",
				notes: "free range, medium",
			},
		]);
		expect(csv).toContain('"free range, medium"');
		const parsed = parseShoppingListCSV(csv);
		expect(parsed[0].notes).toBe("free range, medium");
	});
});

describe("mergeShoppingListItem", () => {
	it("appends a new row when ingredient+unit is new", () => {
		const merged = mergeShoppingListItem([], "whey", 1, "scoop");
		expect(merged).toHaveLength(1);
		expect(merged[0].ingredient_id).toBe("whey");
		expect(merged[0].quantity).toBe(1);
		expect(merged[0].id).toMatch(/^shop-/);
	});

	it("increments quantity for matching ingredient and unit", () => {
		const existing: ShoppingListItem[] = [
			{
				id: "shop-existing",
				ingredient_id: "whey",
				quantity: 2,
				unit: "scoop",
				added_date: "2026-05-01",
				notes: "",
			},
		];
		const merged = mergeShoppingListItem(existing, "whey", 3, "scoop");
		expect(merged).toHaveLength(1);
		expect(merged[0].id).toBe("shop-existing");
		expect(merged[0].quantity).toBe(5);
	});

	it("keeps separate rows for different units", () => {
		const existing: ShoppingListItem[] = [
			{
				id: generateShoppingId(),
				ingredient_id: "milk",
				quantity: 1,
				unit: "ml",
				added_date: "2026-05-01",
				notes: "",
			},
		];
		const merged = mergeShoppingListItem(existing, "milk", 2, "bottle");
		expect(merged).toHaveLength(2);
	});
});
