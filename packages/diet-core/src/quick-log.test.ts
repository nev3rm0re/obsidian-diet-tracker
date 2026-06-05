import { describe, expect, it } from "vitest";
import { applyQuickLog } from "./log-entry";
import { createEmptyDayPlan, createMealPart, createMealSlot, createSlotEntry, type DayPlan } from "./meals-json";

function quickLog(plan: DayPlan, name: string, loggedAt: string) {
	return applyQuickLog({
		plan,
		loggedAt,
		entry: { type: "ingredient", name },
		consumed: [createMealPart("beer", 1, "1can_330ml")],
		updateInventory: false,
		ingredients: [],
		inventoryLots: [],
	});
}

describe("applyQuickLog", () => {
	it("creates a quick-log logged slot when none exists", () => {
		const plan = createEmptyDayPlan("2026-05-27");
		const result = quickLog(plan, "Beer", "22:00");
		const logged = result.plan.slots.filter(s => s.status === "logged");
		expect(logged).toHaveLength(1);
		expect(logged[0].quickLog).toBe(true);
		expect(logged[0].name).toBe("Quick log");
		expect(logged[0].entries[0].name).toBe("Beer");
	});

	it("appends to the same quick-log slot regardless of time gap", () => {
		const plan = createEmptyDayPlan("2026-05-27");
		const first = quickLog(plan, "Beer", "22:00");
		const second = quickLog(first.plan, "Wine", "23:30");
		const logged = second.plan.slots.filter(s => s.status === "logged");
		expect(logged).toHaveLength(1);
		expect(logged[0].entries.map(e => e.name)).toEqual(["Beer", "Wine"]);
	});

	it("starts a new quick-log slot when the latest logged slot is a regular log", () => {
		const plan = createEmptyDayPlan("2026-05-27");
		const regular = createMealSlot("Dinner", "");
		regular.status = "logged";
		regular.loggedAt = "23:00";
		regular.entries.push(createSlotEntry("meal", "Dinner", [createMealPart("rice", 100, "100g")]));
		plan.slots.push(regular);

		const result = quickLog(plan, "Beer", "23:30");
		const quickSlots = result.plan.slots.filter(s => s.quickLog);
		expect(quickSlots).toHaveLength(1);
		expect(result.plan.slots.filter(s => s.status === "logged")).toHaveLength(2);
	});
});
