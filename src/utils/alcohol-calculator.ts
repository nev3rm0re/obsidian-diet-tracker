import type { Ingredient } from "./ingredients-csv";
import { getIngredientNutritionBase } from "./ingredients-csv";
import type { IngredientServingRow } from "./ingredient-servings-csv";
import { resolvePartServing } from "./ingredient-serving-resolver";
import type { MealPart } from "./meals-json";

/** Pure ethanol density at room temperature (g/ml). */
export const ETHANOL_DENSITY_G_PER_ML = 0.789;

/** Metabolizable energy in alcohol (kcal per gram). */
export const KCAL_PER_G_ALCOHOL = 7;

export function isAlcoholicLiquid(ingredient: Ingredient): boolean {
	return getIngredientNutritionBase(ingredient) === "ml"
		&& ingredient.abv_pct != null
		&& ingredient.abv_pct > 0;
}

export function calculatePartVolumeMl(
	part: MealPart,
	ingredient: Ingredient,
	servingRows: IngredientServingRow[]
): number | null {
	if (getIngredientNutritionBase(ingredient) !== "ml") return null;

	const serving = resolvePartServing(part, ingredient, servingRows);
	if (serving.baseUnit !== "ml") return null;

	return part.quantity * serving.amount;
}

/** Grams of pure ethanol for a logged/planned part. */
export function calculatePartAlcoholG(
	part: MealPart,
	ingredient: Ingredient,
	servingRows: IngredientServingRow[]
): number {
	const abv = ingredient.abv_pct;
	if (abv == null || abv <= 0) return 0;

	const volumeMl = calculatePartVolumeMl(part, ingredient, servingRows);
	if (volumeMl == null || volumeMl <= 0) return 0;

	return volumeMl * (abv / 100) * ETHANOL_DENSITY_G_PER_ML;
}

export function alcoholKcalFromGrams(alcoholG: number): number {
	return alcoholG * KCAL_PER_G_ALCOHOL;
}

/** kcal from P/C/F macros only (excludes alcohol energy). */
export function macroKcalFromPFC(proteinG: number, carbsG: number, fatG: number): number {
	return proteinG * 4 + carbsG * 4 + fatG * 9;
}

/**
 * Alcohol energy typically already sits in label kcal for beverages.
 * Returns the portion of label kcal attributable to ethanol (informational).
 */
export function alcoholKcalShare(alcoholG: number): number {
	return alcoholKcalFromGrams(alcoholG);
}
