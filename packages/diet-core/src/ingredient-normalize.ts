import type { Ingredient } from "./ingredients-csv";
import {
	inferNutritionBaseFromLegacyUnit,
	legacyUnitString,
	NUTRITION_STANDARD_AMOUNT,
} from "./serving-units";

function parseNum(val: string | undefined): number | null {
	if (!val || val.trim() === "") return null;
	const num = parseFloat(val);
	return isNaN(num) ? null : num;
}

function looksLikeServingId(val: string | undefined): boolean {
	if (!val || !val.trim()) return false;
	if (parseNum(val) !== null) return false;
	return /^[a-z][a-z0-9_]*$/i.test(val.trim());
}

/** Repair legacy CSV rows where serving id and ABV shifted into wrong columns. */
export function normalizeIngredient(entry: Ingredient, rawParts?: string[]): Ingredient {
	const normalized: Ingredient = { ...entry };

	if (rawParts && rawParts.length >= 14) {
		const col12 = rawParts[12]?.trim();
		const col13 = rawParts[13]?.trim();
		const col14 = rawParts[14]?.trim();

		if (looksLikeServingId(col12) && parseNum(col13) != null) {
			normalized.default_serving_id = col12;
			normalized.abv_pct = parseNum(col13);
			if (col14) {
				normalized.display_name = col14;
			}
		}
	}

	if (!normalized.nutrition_base) {
		normalized.nutrition_base = inferNutritionBaseFromLegacyUnit(normalized.unit);
	}

	if (normalized.nutrition_per == null) {
		normalized.nutrition_per = NUTRITION_STANDARD_AMOUNT;
	}

	if (normalized.nutrition_per === NUTRITION_STANDARD_AMOUNT) {
		normalized.unit = legacyUnitString(normalized.nutrition_base!, normalized.nutrition_per);
	}

	if (!normalized.default_serving_id) {
		normalized.default_serving_id = normalized.nutrition_base;
	}

	return normalized;
}
