import type { DayPlan, Meal, MealSlot, SlotEntry } from "./types.js";

function generateId(): string {
	return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

function normalizePart(part: { ingredient: string; quantity: number; unit: string; plannedTotal?: number }) {
	return {
		...part,
		plannedTotal: part.plannedTotal ?? part.quantity
	};
}

function mealToEntry(meal: Meal): SlotEntry {
	const singlePart = meal.parts.length === 1;
	const ingName = singlePart ? meal.parts[0].ingredient.replace(/_/g, " ").toLowerCase() : "";
	const mealName = meal.name.toLowerCase();
	const looksLikeIngredient =
		singlePart &&
		(mealName === ingName ||
			mealName === ingName + "s" ||
			mealName.includes(ingName));

	return {
		id: meal.id,
		type: looksLikeIngredient ? "ingredient" : "meal",
		name: meal.name,
		show: meal.show,
		parts: meal.parts.map(p => normalizePart(p))
	};
}

function migrateSlot(slot: MealSlot & { meals?: Meal[] }): MealSlot {
	if (slot.entries?.length) {
		return {
			id: slot.id,
			name: slot.name,
			status: slot.status || "planned",
			plannedTime: slot.plannedTime,
			loggedAt: slot.loggedAt,
			entries: slot.entries.map(e => ({
				...e,
				parts: e.parts.map(normalizePart)
			}))
		};
	}

	return {
		id: slot.id,
		name: slot.name,
		status: slot.status || "planned",
		plannedTime: slot.plannedTime,
		loggedAt: slot.loggedAt,
		entries: (slot.meals || []).map(mealToEntry)
	};
}

export function migrateDayPlan(plan: DayPlan): DayPlan {
	return {
		...plan,
		slots: plan.slots.map(migrateSlot)
	};
}

export function createMealSlot(name: string, plannedTime?: string): MealSlot {
	return {
		id: generateId(),
		name,
		status: "planned",
		plannedTime,
		entries: []
	};
}

export function createSlotEntry(
	type: "ingredient" | "meal",
	name: string,
	parts: { ingredient: string; quantity: number; unit: string; plannedTotal?: number }[],
	templateId?: string
): SlotEntry {
	return {
		id: generateId(),
		type,
		name,
		templateId,
		show: true,
		parts: parts.map(normalizePart)
	};
}

export function entryFromIngredient(ingredientId: string, quantity: number, unit: string, displayName?: string): SlotEntry {
	return createSlotEntry(
		"ingredient",
		displayName || ingredientId.replace(/_/g, " "),
		[{ ingredient: ingredientId, quantity, unit, plannedTotal: quantity }]
	);
}

export function entryHasRemaining(entry: SlotEntry): boolean {
	return entry.parts.some(p => p.quantity > 0);
}

export { generateId };
