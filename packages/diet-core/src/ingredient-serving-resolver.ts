import type { Ingredient } from "./ingredients-csv";
import { getIngredientNutritionBase, getIngredientNutritionPer } from "./ingredients-csv";
import {
	getServingRowsForIngredient,
	servingRowToDefinition,
	type IngredientServingRow,
} from "./ingredient-servings-csv";
import type { MealPart } from "./meals-json";
import {
	findServing,
	getGlobalServing,
	getServingsForIngredient,
	parseLegacyUnit,
	resolveServing,
	type BaseUnit,
	type ServingDefinition,
} from "./serving-units";

export function isStandardNutritionUnit(unit: string): boolean {
	const parsed = parseLegacyUnit(unit);
	const compact = unit.toLowerCase().replace(/\s/g, "");
	return parsed.referenceAmount === 100 && /^100(g|ml)/.test(compact);
}

export function extractServingId(unit: string): string {
	const lower = unit.toLowerCase().trim();

	const named = lower.match(/^1([a-z_]+?)_\d+(?:\.\d+)?(?:g|ml)/);
	if (named) return named[1].replace(/_/g, "");

	const onePrefix = lower.match(/^1([a-z_]+)$/);
	if (onePrefix) return onePrefix[1];

	const paren = lower.match(/^([a-z_]+)\s*\(/);
	if (paren) return paren[1];

	if (/^[a-z_]+$/.test(lower)) return lower;

	return lower.replace(/[^a-z0-9_]+/g, "_").replace(/^_|_$/g, "").slice(0, 32) || "serving";
}

export function formatLegacyServingLabel(servingId: string, parsed: { referenceAmount: number; baseUnit: BaseUnit }): string {
	if (parsed.referenceAmount === 1 && servingId.length <= 12) {
		return servingId.replace(/_/g, " ");
	}
	return `${servingId.replace(/_/g, " ")} (${parsed.referenceAmount} ${parsed.baseUnit})`;
}

export function legacyUnitToServingRow(ingredient: Ingredient): IngredientServingRow | null {
	const unit = ingredient.unit.trim();
	if (!unit || isStandardNutritionUnit(unit)) return null;

	const parsed = parseLegacyUnit(unit);
	const servingId = extractServingId(unit);

	return {
		ingredient: ingredient.ingredient,
		serving_id: servingId,
		label: formatLegacyServingLabel(servingId, parsed),
		amount: parsed.referenceAmount,
		base_unit: parsed.baseUnit,
		is_default: true,
	};
}

export function getNutritionReference(ingredient: Ingredient): { per: number; base: BaseUnit } {
	if (ingredient.nutrition_base) {
		return {
			per: ingredient.nutrition_per ?? getIngredientNutritionPer(ingredient),
			base: ingredient.nutrition_base,
		};
	}

	const parsed = parseLegacyUnit(ingredient.unit);
	return { per: parsed.referenceAmount, base: parsed.baseUnit };
}

export function getMergedCustomServings(
	ingredient: Ingredient,
	servingRows: IngredientServingRow[]
): ServingDefinition[] {
	const stored = getServingRowsForIngredient(servingRows, ingredient.ingredient);
	const defs = stored.map(servingRowToDefinition);

	if (stored.length > 0) return defs;

	const legacy = legacyUnitToServingRow(ingredient);
	return legacy ? [servingRowToDefinition(legacy)] : defs;
}

export function getAvailableServings(
	ingredient: Ingredient,
	servingRows: IngredientServingRow[]
): ServingDefinition[] {
	const base = getIngredientNutritionBase(ingredient);
	const custom = getMergedCustomServings(ingredient, servingRows);
	return getServingsForIngredient(base, custom);
}

export function resolvePartServing(
	part: MealPart,
	ingredient: Ingredient,
	servingRows: IngredientServingRow[]
): ServingDefinition {
	const base = getIngredientNutritionBase(ingredient);
	const custom = getMergedCustomServings(ingredient, servingRows);
	const all = getAvailableServings(ingredient, servingRows);
	const partUnit = part.unit.trim();

	if (!partUnit) {
		return resolveServing(base, custom, undefined, ingredient.default_serving_id);
	}

	// Quantity with unit "100ml" / "100g" is raw ml/g (legacy log format), not a count of default servings.
	if (isStandardNutritionUnit(partUnit)) {
		return getGlobalServing(base);
	}

	const byId = findServing(all, partUnit);
	if (byId) return byId;

	const lowerPart = partUnit.toLowerCase();
	if (lowerPart === ingredient.unit.toLowerCase()) {
		const legacy = legacyUnitToServingRow(ingredient);
		if (legacy) return servingRowToDefinition(legacy);
		if (isStandardNutritionUnit(ingredient.unit)) {
			return getGlobalServing(base);
		}
		return resolveServing(base, custom, undefined, ingredient.default_serving_id);
	}

	for (const serving of custom) {
		if (serving.id && lowerPart === serving.id.toLowerCase()) return serving;
	}

	const legacy = legacyUnitToServingRow(ingredient);
	if (legacy && lowerPart === legacy.serving_id.toLowerCase()) {
		return servingRowToDefinition(legacy);
	}

	return getGlobalServing(base);
}

export function getDefaultPartUnit(
	ingredient: Ingredient,
	servingRows: IngredientServingRow[]
): string {
	if (ingredient.default_serving_id) return ingredient.default_serving_id;

	const stored = getServingRowsForIngredient(servingRows, ingredient.ingredient);
	const defaultStored = stored.find(r => r.is_default);
	if (defaultStored) return defaultStored.serving_id;

	const legacy = legacyUnitToServingRow(ingredient);
	if (legacy) return legacy.serving_id;

	return getIngredientNutritionBase(ingredient);
}

export function migrateLegacyServings(
	ingredients: Ingredient[],
	existingRows: IngredientServingRow[]
): { rows: IngredientServingRow[]; changed: boolean } {
	const rows = [...existingRows];
	let changed = false;

	for (const ingredient of ingredients) {
		const hasCustom = rows.some(r => r.ingredient === ingredient.ingredient);
		if (hasCustom) continue;

		const legacy = legacyUnitToServingRow(ingredient);
		if (!legacy) continue;

		rows.push(legacy);
		changed = true;
	}

	return { rows, changed };
}

export function formatPartUnitDisplay(
	part: MealPart,
	ingredient: Ingredient | undefined,
	servingRows: IngredientServingRow[]
): string {
	if (!ingredient) {
		return part.unit ? `${part.quantity} ${part.unit}` : `${part.quantity}×`;
	}

	const serving = resolvePartServing(part, ingredient, servingRows);
	const qtyLabel = part.quantity === 1 && serving.amount !== 1
		? `1 ${serving.label}`
		: `${part.quantity} ${serving.label}`;

	if (serving.global && (serving.id === "g" || serving.id === "ml")) {
		return `${part.quantity} ${serving.id}`;
	}

	const base = getIngredientNutritionBase(ingredient);
	if (serving.id === base && serving.global) {
		return `${part.quantity} ${base}`;
	}

	return qtyLabel;
}
