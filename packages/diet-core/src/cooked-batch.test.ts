import { describe, expect, it } from "vitest";
import { applyLogEntry } from "./log-entry";
import { createMealPart, createMealSlot, createSlotEntry, type DayPlan } from "./meals-json";
import type { Ingredient } from "./ingredients-csv";
import type { InventoryLot } from "./inventory-lots-csv";

const arroz: Ingredient = {
	ingredient: "arroz",
	unit: "1pouch_167g",
	kcal: 211,
	protein_g: 4.5,
	fat_g: 0.5,
	carbs_g: 47,
	fiber_g: 0.7,
	notes: "",
	skip_use_first: false,
};

function lot(quantity: number): InventoryLot {
	return {
		id: "lot-1",
		ingredient_id: "arroz",
		label: "Arroz",
		state: "open",
		quantity,
		unit: "pouch",
		expiry_date: "",
		opened_date: "",
		days_after_open: null,
		pack_size: null,
		skip_use_first: false,
		notes: "",
		remind_on: "",
	};
}

function planWithRiceMeal(): { plan: DayPlan; slotId: string; entryId: string } {
	const slot = createMealSlot("Dinner", "19:00");
	const entry = createSlotEntry("meal", "Rice bowl", [createMealPart("arroz", 1, "pouch")]);
	slot.entries.push(entry);
	const plan: DayPlan = { date: "2026-06-03", dayType: "rest", slots: [slot] };
	return { plan, slotId: slot.id, entryId: entry.id };
}

describe("cooked-batch inventory deduction", () => {
	it("deducts only the eaten amount by default", () => {
		const { plan, slotId, entryId } = planWithRiceMeal();
		const result = applyLogEntry({
			plan,
			planSlotId: slotId,
			entryId,
			loggedAt: "19:30",
			updateInventory: true,
			ingredients: [arroz],
			inventoryLots: [lot(8)],
		});
		expect(result.inventoryLots[0].quantity).toBe(7);
	});

	it("deducts the whole cooked batch when inventoryDeductParts is provided", () => {
		const { plan, slotId, entryId } = planWithRiceMeal();
		const result = applyLogEntry({
			plan,
			planSlotId: slotId,
			entryId,
			loggedAt: "19:30",
			updateInventory: true,
			ingredients: [arroz],
			inventoryLots: [lot(8)],
			inventoryDeductParts: [createMealPart("arroz", 3, "pouch")],
		});
		// Whole batch (3 pouches) leaves stock, even though one serving was eaten.
		expect(result.inventoryLots[0].quantity).toBe(5);
		// Logged calories still reflect only what was eaten (one pouch).
		const logged = result.plan.slots.find(s => s.status === "logged");
		expect(logged?.entries[0].parts[0].quantity).toBe(1);
	});
});
