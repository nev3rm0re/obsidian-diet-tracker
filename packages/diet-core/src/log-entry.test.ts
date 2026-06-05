import { describe, expect, it } from "vitest";
import { getDayRolloverMinutes } from "./diet-day";
import {
	applyLogAllRemainingInSlot,
	applyLogEntry,
	findMergeTargetLogSlot,
	LOG_MERGE_WINDOW_MINUTES,
} from "./log-entry";
import {
	createMealPart,
	createMealSlot,
	createSlotEntry,
	entryFromIngredient,
	type DayPlan,
	type MealSlot
} from "./meals-json";

const NO_INVENTORY: [] = [];

function breakfastMealEntry() {
	return createSlotEntry("meal", "Breakfast w/ toasts", [
		createMealPart("egg_whole_large", 1, "1egg"),
		createMealPart("heinz_baked_beans", 1, "1can_415g"),
		createMealPart("panceta_curada", 40, "100g"),
		createMealPart("integral_bread", 2, "1slice_31.5g")
	]);
}

function planWithBreakfast(entry = breakfastMealEntry()): DayPlan {
	const slot = createMealSlot("Breakfast", "10:00");
	slot.entries.push(entry);
	return { date: "2026-05-27", dayType: "rest", slots: [slot] };
}

function plannedBreakfastSlot(plan: DayPlan): MealSlot {
	return plan.slots.find(s => s.status === "planned" && s.name === "Breakfast")!;
}

function logEntry(
	plan: DayPlan,
	slot: MealSlot,
	entryId: string,
	opts: { partIndex?: number; logQuantity?: number; loggedAt?: string } = {}
) {
	return applyLogEntry({
		plan,
		planSlotId: slot.id,
		entryId,
		partIndex: opts.partIndex,
		logQuantity: opts.logQuantity,
		loggedAt: opts.loggedAt ?? "10:15",
		updateInventory: false,
		ingredients: [],
		inventoryLots: NO_INVENTORY
	});
}

describe("applyLogEntry", () => {
	it("logs all remaining parts when logging a whole meal", () => {
		const plan = planWithBreakfast();
		const slot = plannedBreakfastSlot(plan);
		const entryId = slot.entries[0].id;

		const result = logEntry(plan, slot, entryId);

		expect(result.logged).toBe(true);
		expect(result.warnings).toEqual([]);

		const loggedSlots = result.plan.slots.filter(s => s.status === "logged");
		expect(loggedSlots).toHaveLength(1);
		expect(loggedSlots[0].name).toBe("Breakfast");
		expect(loggedSlots[0].entries[0].name).toBe("Breakfast w/ toasts");
		expect(loggedSlots[0].entries[0].parts).toHaveLength(4);
		expect(loggedSlots[0].entries[0].parts.map(p => p.ingredient)).toEqual([
			"egg_whole_large",
			"heinz_baked_beans",
			"panceta_curada",
			"integral_bread"
		]);

		expect(plannedBreakfastSlot(result.plan)).toBeUndefined();
	});

	it("logs only the requested part when partIndex is set", () => {
		const plan = planWithBreakfast();
		const slot = plannedBreakfastSlot(plan);
		const entryId = slot.entries[0].id;

		const result = logEntry(plan, slot, entryId, { partIndex: 1 });

		expect(result.logged).toBe(true);
		const logged = result.plan.slots.find(s => s.status === "logged")!;
		expect(logged.entries[0].parts).toEqual([
			{ ingredient: "heinz_baked_beans", quantity: 1, unit: "can", plannedTotal: 1 }
		]);

		const remaining = plannedBreakfastSlot(result.plan)!.entries[0];
		expect(remaining.parts[0].quantity).toBe(1);
		expect(remaining.parts[1].quantity).toBe(0);
		expect(remaining.parts[2].quantity).toBe(40);
		expect(remaining.parts[3].quantity).toBe(2);
	});

	it("regression: logs remaining parts when the first ingredient was already logged", () => {
		const entry = breakfastMealEntry();
		entry.parts[0].quantity = 0;
		const plan = planWithBreakfast(entry);
		const slot = plannedBreakfastSlot(plan);

		const result = logEntry(plan, slot, entry.id);

		expect(result.logged).toBe(true);
		const logged = result.plan.slots.find(s => s.status === "logged")!;
		expect(logged.entries[0].parts.map(p => p.ingredient)).toEqual([
			"heinz_baked_beans",
			"panceta_curada",
			"integral_bread"
		]);
		expect(plannedBreakfastSlot(result.plan)).toBeUndefined();
	});

	it("returns logged false when a specific part has nothing left", () => {
		const entry = breakfastMealEntry();
		entry.parts[0].quantity = 0;
		const plan = planWithBreakfast(entry);
		const slot = plannedBreakfastSlot(plan);

		const result = logEntry(plan, slot, entry.id, { partIndex: 0 });

		expect(result.logged).toBe(false);
		expect(result.warnings[0]).toMatch(/nothing left to log/i);
		expect(result.plan.slots.filter(s => s.status === "logged")).toHaveLength(0);
	});

	it("returns logged false when whole meal has no remaining parts", () => {
		const entry = breakfastMealEntry();
		entry.parts.forEach(p => { p.quantity = 0; });
		const plan = planWithBreakfast(entry);
		const slot = plannedBreakfastSlot(plan);

		const result = logEntry(plan, slot, entry.id);

		expect(result.logged).toBe(false);
		expect(result.warnings[0]).toMatch(/nothing left to log/i);
	});

	it("supports partial quantity on a single ingredient entry", () => {
		const slot = createMealSlot("Snack");
		const entry = entryFromIngredient("banana", 4, "unit");
		slot.entries.push(entry);
		const plan: DayPlan = { date: "2026-05-27", dayType: "rest", slots: [slot] };

		const result = logEntry(plan, slot, entry.id, { logQuantity: 2 });

		expect(result.logged).toBe(true);
		const planned = result.plan.slots.find(s => s.status === "planned")!;
		expect(planned.entries[0].parts[0].quantity).toBe(2);
		const logged = result.plan.slots.find(s => s.status === "logged")!;
		expect(logged.entries[0].parts[0].quantity).toBe(2);
	});

	it("merges into an existing log slot within the merge window", () => {
		const plan = planWithBreakfast();
		const slot = plannedBreakfastSlot(plan);
		const entryId = slot.entries[0].id;

		const first = logEntry(plan, slot, entryId, { partIndex: 0, loggedAt: "10:00" });
		const second = logEntry(first.plan, plannedBreakfastSlot(first.plan)!, entryId, {
			partIndex: 1,
			loggedAt: "10:20"
		});

		expect(second.logged).toBe(true);
		const loggedSlots = second.plan.slots.filter(s => s.status === "logged");
		expect(loggedSlots).toHaveLength(1);
		expect(loggedSlots[0].loggedAt).toBe("10:00");
		expect(loggedSlots[0].entries[0].parts.map(p => p.ingredient)).toEqual([
			"egg_whole_large",
			"heinz_baked_beans"
		]);
	});

	it("creates a separate log slot outside the merge window", () => {
		const plan = planWithBreakfast();
		const slot = plannedBreakfastSlot(plan);
		const entryId = slot.entries[0].id;

		const first = logEntry(plan, slot, entryId, { partIndex: 0, loggedAt: "10:00" });
		const second = logEntry(first.plan, plannedBreakfastSlot(first.plan)!, entryId, {
			partIndex: 1,
			loggedAt: "10:45"
		});

		expect(second.logged).toBe(true);
		expect(second.plan.slots.filter(s => s.status === "logged")).toHaveLength(2);
		expect(LOG_MERGE_WINDOW_MINUTES).toBe(30);
	});

	it("merges post-midnight log into late evening slot on diet-day timeline", () => {
		const rollover = getDayRolloverMinutes("04:00");
		const evening = createMealSlot("Snack", "23:50");
		evening.status = "logged";
		evening.loggedAt = "23:50";
		evening.entries.push(createSlotEntry("ingredient", "popcorn", [createMealPart("banana", 1, "g")]));

		const target = findMergeTargetLogSlot([evening], "00:20", "Snack", rollover);
		expect(target?.id).toBe(evening.id);
	});

	it("does not merge logs from a different meal time name", () => {
		const whey = createMealSlot("Whey shake", "13:30");
		whey.status = "logged";
		whey.loggedAt = "13:30";
		whey.entries.push(
			createSlotEntry("meal", "Whey shake", [createMealPart("whey", 1, "scoop")])
		);

		const target = findMergeTargetLogSlot([whey], "13:35", "Before sleep", null);
		expect(target).toBeNull();
	});

	it("merges sequential logs within the same meal time name", () => {
		const beforeSleep = createMealSlot("Before sleep", "22:00");
		beforeSleep.status = "logged";
		beforeSleep.loggedAt = "22:00";
		beforeSleep.entries.push(
			createSlotEntry("meal", "Casein shake", [createMealPart("casein", 1, "scoop")])
		);

		const target = findMergeTargetLogSlot([beforeSleep], "22:15", "Before sleep", null);
		expect(target?.id).toBe(beforeSleep.id);
	});
});

describe("applyLogAllRemainingInSlot", () => {
	it("logs every entry with remaining quantity in the slot", () => {
		const slot = createMealSlot("Breakfast", "10:00");
		slot.entries.push(breakfastMealEntry());
		slot.entries.push(entryFromIngredient("banana", 1, "unit"));
		const plan: DayPlan = { date: "2026-05-27", dayType: "rest", slots: [slot] };

		const result = applyLogAllRemainingInSlot(
			plan,
			slot.id,
			"10:30",
			false,
			[],
			NO_INVENTORY
		);

		expect(result.logged).toBe(true);
		expect(result.warnings).toEqual([]);
		expect(result.plan.slots.filter(s => s.status === "planned")).toHaveLength(0);
		expect(result.plan.slots.filter(s => s.status === "logged")).toHaveLength(1);
		expect(result.plan.slots[0].entries).toHaveLength(2);
	});

	it("regression: log all succeeds after first ingredient was partially logged", () => {
		const entry = breakfastMealEntry();
		entry.parts[0].quantity = 0;
		const slot = createMealSlot("Breakfast", "10:00");
		slot.entries.push(entry);
		const plan: DayPlan = { date: "2026-05-27", dayType: "rest", slots: [slot] };

		const result = applyLogAllRemainingInSlot(
			plan,
			slot.id,
			"16:30",
			false,
			[],
			NO_INVENTORY
		);

		expect(result.logged).toBe(true);
		const logged = result.plan.slots.find(s => s.status === "logged")!;
		expect(logged.entries[0].parts.map(p => p.ingredient)).toEqual([
			"heinz_baked_beans",
			"panceta_curada",
			"integral_bread"
		]);
	});

	it("returns logged false when the slot has nothing left", () => {
		const entry = breakfastMealEntry();
		entry.parts.forEach(p => { p.quantity = 0; });
		const slot = createMealSlot("Breakfast");
		slot.entries.push(entry);
		const plan: DayPlan = { date: "2026-05-27", dayType: "rest", slots: [slot] };

		const result = applyLogAllRemainingInSlot(
			plan,
			slot.id,
			"10:00",
			false,
			[],
			NO_INVENTORY
		);

		expect(result.logged).toBe(false);
	});
});
