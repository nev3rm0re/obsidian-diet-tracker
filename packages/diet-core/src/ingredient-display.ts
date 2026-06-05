import type { Ingredient } from "./ingredients-csv";
import type { MealPart, MealSlot, SlotEntry } from "./meals-json";
import type { IngredientServingRow } from "./ingredient-servings-csv";
import { formatPartUnitDisplay } from "./ingredient-serving-resolver";
import { getIngredientNutritionBase, getIngredientNutritionPer } from "./ingredients-csv";

/** Fallback label when no display_name is set (snake_case → words). */
export function formatIngredientIdAsLabel(id: string): string {
	return id.replace(/_/g, " ");
}

/** Human-readable name for UI; prefers explicit display_name. */
export function getIngredientDisplayName(ingredient: Pick<Ingredient, "ingredient" | "display_name">): string {
	const explicit = ingredient.display_name?.trim();
	if (explicit) return explicit;
	return formatIngredientIdAsLabel(ingredient.ingredient);
}

/** Resolve an ingredient id (or legacy stored label) to a display name. */
export function resolveIngredientDisplayName(
	ingredientId: string,
	ingredients: Pick<Ingredient, "ingredient" | "display_name">[]
): string {
	const ing = ingredients.find(i => i.ingredient === ingredientId);
	if (ing) return getIngredientDisplayName(ing);
	return formatIngredientIdAsLabel(ingredientId);
}

/** Resolve a stored name only when it is a raw ingredient id (snake_case). */
export function resolveStoredNameAsDisplayName(
	storedName: string,
	ingredients: Pick<Ingredient, "ingredient" | "display_name">[]
): string {
	const byId = ingredients.find(i => i.ingredient === storedName);
	if (byId) return getIngredientDisplayName(byId);
	return storedName;
}

/** Quantity + serving label + ingredient display name (for logged meal rows). */
export function formatPartDisplayLine(
	part: MealPart,
	ingredients: Ingredient[],
	servingRows: IngredientServingRow[]
): string {
	const ingredient = ingredients.find(i => i.ingredient === part.ingredient);
	const unitLabel = formatPartUnitDisplay(part, ingredient, servingRows);
	const name = ingredient
		? getIngredientDisplayName(ingredient)
		: formatIngredientIdAsLabel(part.ingredient);
	return `${unitLabel} ${name}`;
}

/** Display label for entry/slot titles — keeps hand-entered names, only upgrades raw ids. */
export function resolveSlotEntryDisplayName(
	entry: Pick<SlotEntry, "type" | "name" | "parts">,
	ingredients: Pick<Ingredient, "ingredient" | "display_name">[]
): string {
	if (entry.type === "meal") {
		return entry.name;
	}
	return resolveStoredNameAsDisplayName(entry.name, ingredients);
}

/** Display label for a logged slot title — always the slot name from the plan. */
export function resolveLoggedSlotDisplayName(
	slot: Pick<MealSlot, "name" | "entries">,
	ingredients: Pick<Ingredient, "ingredient" | "display_name">[]
): string {
	return resolveStoredNameAsDisplayName(slot.name, ingredients);
}

/** Secondary line under display name (id + nutrition base). */
export function getIngredientSubtitle(ingredient: Ingredient): string {
	const base = getIngredientNutritionBase(ingredient);
	const per = getIngredientNutritionPer(ingredient);
	return `${ingredient.ingredient} · per ${per} ${base}`;
}

/** Stable id from a display name (same rules as add-ingredient form). */
export function ingredientIdFromDisplayName(displayName: string): string {
	return displayName.trim().toLowerCase().replace(/\s+/g, "_");
}
