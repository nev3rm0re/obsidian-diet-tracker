import type { IngredientServingRow } from "./ingredient-servings-csv";
import { getServingRowsForIngredient } from "./ingredient-servings-csv";
import { extractServingId, getAvailableServings, isStandardNutritionUnit } from "./ingredient-serving-resolver";
import type { Ingredient } from "./ingredients-csv";
import type { MealPart } from "./meals-json";
import type { BaseUnit } from "./serving-units";
import type { InventoryLot } from "./inventory-lots-csv";

/** Per-ingredient overrides when extractServingId does not match CSV serving_id. */
const INGREDIENT_UNIT_ALIASES: Record<string, Record<string, string>> = {
	egg_whole_large: { "1egg": "large_egg", egg: "large_egg" },
};

/** Legacy unit patterns → preferred serving_id when present in ingredient-servings.csv. */
export function legacyUnitCandidates(unit: string, ingredientId: string): string[] {
	const trimmed = unit.trim();
	const out: string[] = [];

	const alias = INGREDIENT_UNIT_ALIASES[ingredientId]?.[trimmed];
	if (alias) out.push(alias);

	const extracted = extractServingId(trimmed);
	if (extracted && extracted !== trimmed) out.push(extracted);

	// Legacy "1can_330ml" / "1can_415g" only — not modern ids like can_500.
	if (/^1can_\d+/i.test(trimmed)) out.push("can");
	if (/^1slice_\d+/i.test(trimmed)) out.push("slice");
	if (/^1pouch_\d+/i.test(trimmed)) out.push("pouch");
	if (/^1piece_\d+/i.test(trimmed)) out.push("piece");
	if (/^1glass_\d+/i.test(trimmed)) out.push("glass");
	if (/^1scoop$/i.test(trimmed)) out.push("scoop");

	const paren = trimmed.match(/^([a-z_]+)\s*\(/i);
	if (paren) out.push(paren[1].toLowerCase());

	return [...new Set(out.filter(Boolean))];
}

/** Units like "30g" / "250ml" that embed an amount — not valid serving ids. */
function parseEmbeddedAmountUnit(unit: string): { amount: number; base: BaseUnit } | null {
	const match = unit.trim().match(/^(\d+(?:\.\d+)?)(g|ml)$/i);
	if (!match || isStandardNutritionUnit(unit)) return null;
	return { amount: parseFloat(match[1]), base: match[2].toLowerCase() as BaseUnit };
}

function isKnownServingUnit(unit: string, ingredientId: string, servingRows: IngredientServingRow[]): boolean {
	const trimmed = unit.trim();
	if (!trimmed || trimmed === "g" || trimmed === "ml" || isStandardNutritionUnit(trimmed)) return true;
	const rows = getServingRowsForIngredient(servingRows, ingredientId);
	return rows.some(r => r.serving_id === trimmed);
}

/**
 * Rewrite embedded-amount units (e.g. "30g" → scoop, or qty 1 "30g" → 30 g).
 * Also used for inventory lot units.
 */
export function migrateEmbeddedAmountUnit(
	quantity: number,
	unit: string,
	ingredientId: string,
	servingRows: IngredientServingRow[] = [],
	plannedTotal?: number
): { quantity: number; unit: string; plannedTotal?: number } {
	const embedded = parseEmbeddedAmountUnit(unit);
	if (!embedded) {
		return { quantity, unit, plannedTotal };
	}

	const ingredientServings = getServingRowsForIngredient(servingRows, ingredientId);
	const servingMatch = ingredientServings.find(
		r => r.amount === embedded.amount && r.base_unit === embedded.base
	);

	if (servingMatch) {
		return {
			quantity,
			unit: servingMatch.serving_id,
			plannedTotal: quantity,
		};
	}

	if (quantity === 1) {
		return { quantity: embedded.amount, unit: embedded.base, plannedTotal: embedded.amount };
	}

	return { quantity, unit: embedded.base, plannedTotal: plannedTotal ?? quantity };
}

export function lotUnitNeedsFix(
	lot: InventoryLot,
	servingRows: IngredientServingRow[] = [],
	ingredient?: Ingredient
): boolean {
	if (!lot.ingredient_id || !lot.unit?.trim()) return false;
	const trimmed = lot.unit.trim();
	if (trimmed === "g" || trimmed === "ml" || isStandardNutritionUnit(trimmed)) return false;
	if (parseEmbeddedAmountUnit(trimmed)) return true;
	if (isKnownServingUnit(trimmed, lot.ingredient_id, servingRows)) return false;
	if (ingredient && getAvailableServings(ingredient, servingRows).some(s => s.id === trimmed)) {
		return false;
	}
	return true;
}

export function migrateLegacyLotUnit(
	lot: InventoryLot,
	servingRows: IngredientServingRow[] = []
): InventoryLot {
	if (!lot.ingredient_id || !lot.unit?.trim()) return lot;
	if (isKnownServingUnit(lot.unit, lot.ingredient_id, servingRows)) return lot;

	const migrated = migrateEmbeddedAmountUnit(
		lot.quantity ?? 0,
		lot.unit,
		lot.ingredient_id,
		servingRows
	);

	if (migrated.unit === lot.unit && migrated.quantity === (lot.quantity ?? 0)) return lot;
	return { ...lot, quantity: migrated.quantity, unit: migrated.unit };
}

/**
 * Rewrite legacy part.unit strings (e.g. 1can_415g, 1glass_250ml) to canonical serving_id
 * from ingredient-servings.csv when available.
 */
export function migrateLegacyPartUnit(
	part: MealPart,
	servingRows: IngredientServingRow[] = []
): MealPart {
	const unit = part.unit?.trim();
	if (!unit) return part;

	if (unit === "g" || unit === "ml" || isStandardNutritionUnit(unit)) {
		return part;
	}

	const ingredientServings = getServingRowsForIngredient(servingRows, part.ingredient);
	const servingIds = new Set(ingredientServings.map(r => r.serving_id));

	if (servingIds.has(unit)) return part;

	const embedded = migrateEmbeddedAmountUnit(
		part.quantity,
		unit,
		part.ingredient,
		servingRows,
		part.plannedTotal
	);
	if (embedded.unit !== unit) {
		return { ...part, ...embedded };
	}

	for (const candidate of legacyUnitCandidates(unit, part.ingredient)) {
		if (servingIds.has(candidate)) {
			return { ...part, unit: candidate };
		}
	}

	// cola_can etc.: can_330 → can when can_330 is not a defined serving id.
	if (/^can_\d+$/i.test(unit) && servingIds.has("can") && !servingIds.has(unit)) {
		return { ...part, unit: "can" };
	}

	// No CSV rows — strip legacy prefixes only (never collapse can_500 → can).
	if (ingredientServings.length === 0) {
		const [first] = legacyUnitCandidates(unit, part.ingredient);
		if (first && first !== unit) {
			if (/^can_\d+$/i.test(unit) && first === "can") return part;
			return { ...part, unit: first };
		}
	}

	return part;
}

export function migratePartsUnits(
	parts: MealPart[],
	servingRows: IngredientServingRow[] = []
): MealPart[] {
	return parts.map(p => migrateLegacyPartUnit(p, servingRows));
}
