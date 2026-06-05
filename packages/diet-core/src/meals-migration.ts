import type { DayPlan, MealPart, MealSlot, SlotEntry } from "./meals-json";
import { generateId, normalizePart } from "./meals-json";

interface LegacyMeal {
	id: string;
	name: string;
	show: boolean;
	parts: MealPart[];
}

function mealToEntry(meal: LegacyMeal): SlotEntry {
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

function migrateSlot(slot: MealSlot & { meals?: LegacyMeal[] }): MealSlot {
	if (slot.entries?.length) {
		return {
			id: slot.id,
			name: slot.name,
			status: slot.status || "planned",
			plannedTime: slot.plannedTime,
			loggedAt: slot.loggedAt,
			entries: slot.entries.map(e => ({
				...e,
				parts: e.parts.map(p => normalizePart(p))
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
	const migrated = {
		...plan,
		slots: plan.slots.map(migrateSlot),
	};
	return migrateServingsMultiplierV2(migrated);
}

/** One-time: legacy entries stored scaled parts + servings; convert to base parts × multiplier. */
function migrateServingsMultiplierV2(plan: DayPlan): DayPlan {
	if (plan.meta?.servingsMultiplierV2) return plan;

	let changed = false;
	const slots = plan.slots.map(slot => ({
		...slot,
		entries: slot.entries.map(entry => {
			const servings = entry.servings ?? 1;
			if (servings === 1) return entry;
			changed = true;
			return {
				...entry,
				parts: entry.parts.map(p => ({
					...p,
					quantity: p.quantity / servings,
					plannedTotal: (p.plannedTotal ?? p.quantity) / servings,
				})),
			};
		}),
	}));

	if (!changed) {
		return { ...plan, slots, meta: { ...plan.meta, servingsMultiplierV2: true } };
	}

	return {
		...plan,
		slots,
		meta: { ...plan.meta, servingsMultiplierV2: true },
	};
}
