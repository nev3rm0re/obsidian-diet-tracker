import type { Ingredient } from "./ingredients-csv";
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
