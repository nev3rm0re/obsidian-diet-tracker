import type { Ingredient } from "./ingredients-csv";
import type { IngredientServingRow } from "./ingredient-servings-csv";
import { formatPartUnitDisplay, isStandardNutritionUnit, resolvePartServing } from "./ingredient-serving-resolver";
import type { InventoryLot } from "./inventory-lots-csv";
import { formatLotQuantity } from "./inventory-lots-csv";
import type { MealPart } from "./meals-json";
import { formatBaseEquivalent } from "./serving-units";

export interface LotDisplayParts {
	primary: string;
	/** Base g/ml equivalent when the lot unit is a serving, not raw g/ml. */
	secondary: string | null;
}

function isBaseLotUnit(unit: string): boolean {
	const u = unit.trim().toLowerCase();
	return u === "g" || u === "ml" || isStandardNutritionUnit(u);
}

/** Primary human-readable qty + optional base equivalent for inventory tables. */
export function formatLotDisplayParts(
	lot: InventoryLot,
	ingredient: Ingredient | undefined,
	servingRows: IngredientServingRow[]
): LotDisplayParts {
	const qty = lot.quantity;
	if (qty === null) {
		return { primary: "—", secondary: null };
	}

	if (!ingredient || !lot.unit?.trim()) {
		const primary = `${formatLotQuantity(qty)} ${lot.unit || ""}`.trim();
		return { primary, secondary: null };
	}

	const part: MealPart = { ingredient: lot.ingredient_id, quantity: qty, unit: lot.unit };
	const primary = formatPartUnitDisplay(part, ingredient, servingRows);

	if (isBaseLotUnit(lot.unit)) {
		return { primary, secondary: null };
	}

	const serving = resolvePartServing(part, ingredient, servingRows);
	return { primary, secondary: formatBaseEquivalent(qty, serving) };
}

/** Human-readable lot qty: e.g. "5.28 pouches (880 g)" or "0.75 pack (750 ml)". */
export function formatLotDisplay(
	lot: InventoryLot,
	ingredient: Ingredient | undefined,
	servingRows: IngredientServingRow[]
): string {
	const { primary, secondary } = formatLotDisplayParts(lot, ingredient, servingRows);
	if (!secondary) return primary;
	return `${primary} (${secondary})`;
}

/** Days until remind_on (0 = today, negative = overdue). Null when unset or invalid. */
export function remindDaysLeft(remindOn: string, anchorDate?: string): number | null {
	if (!remindOn.trim()) return null;
	const anchor = anchorDate ? new Date(anchorDate + "T12:00:00") : new Date();
	anchor.setHours(0, 0, 0, 0);
	const remind = new Date(remindOn + "T12:00:00");
	if (Number.isNaN(remind.getTime())) return null;
	remind.setHours(0, 0, 0, 0);
	const msPerDay = 24 * 60 * 60 * 1000;
	return Math.round((remind.getTime() - anchor.getTime()) / msPerDay);
}

export function formatRemindDaysLabel(daysLeft: number): string {
	if (daysLeft < 0) return `${Math.abs(daysLeft)}d overdue`;
	if (daysLeft === 0) return "today";
	return `${daysLeft}d`;
}

export function addRemindDays(fromDate: Date, days: number): string {
	const d = new Date(fromDate);
	d.setDate(d.getDate() + days);
	return d.toISOString().slice(0, 10);
}
