import type { IngredientServingRow } from "./ingredient-servings-csv";
import type { Ingredient } from "./ingredients-csv";
import { getDefaultPartUnit } from "./ingredient-serving-resolver";
import type { DayPlan, MealPart } from "./meals-json";
import { collectPlannedPartsFromPlans } from "./inventory-overview";
import {
	generateShoppingId,
	type ShoppingListItem,
} from "./shopping-list-csv";
import { toLocalDateString } from "./diet-day";

/** Aggregate planned parts into shopping list items (merge by ingredient + unit). */
export function buildShoppingListFromPlans(
	plansByDate: Map<string, DayPlan | null>,
	start: string,
	end: string,
	ingredients: Ingredient[],
	servingRows: IngredientServingRow[] = []
): ShoppingListItem[] {
	const parts = collectPlannedPartsFromPlans(plansByDate, start, end);
	const merged = new Map<string, { ingredient_id: string; quantity: number; unit: string }>();

	for (const part of parts) {
		const ing = ingredients.find(i => i.ingredient === part.ingredient);
		const unit = part.unit || (ing ? getDefaultPartUnit(ing, servingRows) : "g");
		const key = `${part.ingredient}\0${unit}`;
		const existing = merged.get(key);
		if (existing) {
			existing.quantity += part.quantity;
		} else {
			merged.set(key, { ingredient_id: part.ingredient, quantity: part.quantity, unit });
		}
	}

	const today = toLocalDateString(new Date());
	return [...merged.values()].map(row => ({
		id: generateShoppingId(),
		ingredient_id: row.ingredient_id,
		quantity: Math.round(row.quantity * 100) / 100,
		unit: row.unit,
		added_date: today,
		notes: "from planned meals",
	}));
}

/** Merge suggested items into an existing shopping list. */
export function mergeShoppingListItems(
	existing: ShoppingListItem[],
	suggested: ShoppingListItem[]
): ShoppingListItem[] {
	let result = [...existing];
	for (const item of suggested) {
		const match = result.find(i => i.ingredient_id === item.ingredient_id && i.unit === item.unit);
		if (match) {
			match.quantity += item.quantity;
		} else {
			result.push({ ...item, id: generateShoppingId() });
		}
	}
	return result;
}
