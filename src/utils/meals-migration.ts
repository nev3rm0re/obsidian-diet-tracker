import type { DayPlan, Meal, MealPart, MealSlot, SlotEntry } from "./meals-json";
import { generateId, normalizePart } from "./meals-json";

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

	const entries: SlotEntry[] = (slot.meals || []).map(mealToEntry);

	return {
		id: slot.id,
		name: slot.name,
		status: slot.status || "planned",
		plannedTime: slot.plannedTime,
		loggedAt: slot.loggedAt,
		entries
	};
}

export function migrateDayPlan(plan: DayPlan): DayPlan {
	return {
		...plan,
		slots: plan.slots.map(migrateSlot)
	};
}
