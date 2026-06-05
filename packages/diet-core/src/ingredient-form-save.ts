import type { Ingredient } from "./ingredients-csv";
import { ingredientIdFromDisplayName } from "./ingredient-display";
import type { IngredientServingRow } from "./ingredient-servings-csv";
import {
	legacyUnitString,
	normalizeMacrosToStandardBase,
	NUTRITION_STANDARD_AMOUNT,
	type BaseUnit,
	type MacroValues,
} from "./serving-units";

const RESERVED_SERVING_IDS = new Set(["g", "ml"]);

export interface IngredientFormPayload {
	ingredient: Ingredient;
	initialServing?: IngredientServingRow;
}

export interface IngredientFormFieldValues {
	displayName: string;
	nutritionBase: BaseUnit;
	referenceAmount: number;
	kcal: number | null;
	protein_g: number | null;
	fat_g: number | null;
	carbs_g: number | null;
	fiber_g: number | null;
	abv_pct: number | null;
	notes: string;
	addCustomServing?: boolean;
	servingId?: string;
	servingLabel?: string;
	servingAmount?: number;
}

export type IngredientFormBuildResult =
	| { ok: true; payload: IngredientFormPayload }
	| { ok: false; error: string };

/** True when the add-ingredient form should create a custom log unit row. */
export function wantsAddCustomServing(opts: {
	checkboxChecked: boolean;
	servingId: string;
}): boolean {
	return opts.checkboxChecked || Boolean(opts.servingId.trim());
}

export function parseServingIdInput(raw: string): string {
	return raw.trim().toLowerCase().replace(/\s+/g, "_");
}

export function buildCustomServingRow(
	ingredientId: string,
	servingId: string,
	label: string,
	amount: number,
	base: BaseUnit,
	existingRows: IngredientServingRow[]
): IngredientServingRow | string {
	if (!servingId) return "Serving id is required";
	if (RESERVED_SERVING_IDS.has(servingId)) {
		return `"${servingId}" is reserved — use a name like "can" or "bottle"`;
	}
	if (!amount || amount <= 0) return "Amount must be greater than 0";
	if (existingRows.some(r => r.serving_id === servingId)) return "Serving id already exists";

	return {
		ingredient: ingredientId,
		serving_id: servingId,
		label: label || servingId.replace(/_/g, " "),
		amount,
		base_unit: base,
		is_default: existingRows.length === 0,
	};
}

export function buildIngredientFormPayload(
	mode: "add" | "edit",
	existing: Ingredient | undefined,
	fields: IngredientFormFieldValues,
	existingServingsForIngredient: IngredientServingRow[] = []
): IngredientFormBuildResult {
	const displayName = fields.displayName.trim();
	if (!displayName) {
		return { ok: false, error: "Display name is required" };
	}

	const nutritionBase = fields.nutritionBase;
	const referenceAmount = fields.referenceAmount;
	if (!referenceAmount || referenceAmount <= 0) {
		return { ok: false, error: "Reference amount must be greater than 0" };
	}

	const built: Ingredient = mode === "edit"
		? { ...existing! }
		: {
			ingredient: ingredientIdFromDisplayName(displayName),
			unit: legacyUnitString(nutritionBase, NUTRITION_STANDARD_AMOUNT),
			kcal: null,
			protein_g: null,
			fat_g: null,
			carbs_g: null,
			fiber_g: null,
			notes: "",
			skip_use_first: false,
			nutrition_base: nutritionBase,
			nutrition_per: NUTRITION_STANDARD_AMOUNT,
			default_serving_id: nutritionBase,
			abv_pct: null,
		};

	if (!built.ingredient) {
		return { ok: false, error: "Could not derive ingredient id from display name" };
	}

	built.display_name = displayName;
	built.kcal = fields.kcal;
	built.protein_g = fields.protein_g;
	built.fat_g = fields.fat_g;
	built.carbs_g = fields.carbs_g;
	built.fiber_g = fields.fiber_g;
	built.notes = fields.notes;
	built.nutrition_base = nutritionBase;
	built.nutrition_per = referenceAmount;
	built.unit = legacyUnitString(built.nutrition_base, built.nutrition_per);
	if (built.default_serving_id === "g" || built.default_serving_id === "ml") {
		built.default_serving_id = nutritionBase;
	}
	built.abv_pct = nutritionBase === "ml" && fields.abv_pct != null ? fields.abv_pct : null;

	if (mode === "add") {
		const rawMacros: MacroValues = {
			kcal: built.kcal,
			protein_g: built.protein_g,
			fat_g: built.fat_g,
			carbs_g: built.carbs_g,
			fiber_g: built.fiber_g,
		};
		const normalized = normalizeMacrosToStandardBase(rawMacros, referenceAmount);
		built.kcal = normalized.kcal;
		built.protein_g = normalized.protein_g;
		built.fat_g = normalized.fat_g;
		built.carbs_g = normalized.carbs_g;
		built.fiber_g = normalized.fiber_g;
		built.nutrition_per = NUTRITION_STANDARD_AMOUNT;
		built.unit = legacyUnitString(nutritionBase, NUTRITION_STANDARD_AMOUNT);
	}

	let initialServing: IngredientServingRow | undefined;

	if (mode === "add" && fields.addCustomServing) {
		const servingAmount =
			fields.servingAmount != null && fields.servingAmount > 0
				? fields.servingAmount
				: referenceAmount;
		const servingId = parseServingIdInput(fields.servingId ?? "");
		const row = buildCustomServingRow(
			built.ingredient,
			servingId,
			fields.servingLabel?.trim() ?? "",
			servingAmount,
			nutritionBase,
			existingServingsForIngredient
		);
		if (typeof row === "string") {
			return { ok: false, error: row };
		}

		built.default_serving_id = servingId;
		initialServing = { ...row, is_default: true };
	}

	return { ok: true, payload: { ingredient: built, initialServing } };
}

export function applyIngredientFormSave(
	ingredients: Ingredient[],
	servings: IngredientServingRow[],
	mode: "add" | "edit",
	payload: IngredientFormPayload
): {
	ingredients: Ingredient[];
	servings: IngredientServingRow[];
	shouldSaveServings: boolean;
} {
	if (mode === "add") {
		const nextIngredients = [...ingredients, payload.ingredient];
		let nextServings = servings;
		if (payload.initialServing) {
			nextServings = [...servings, payload.initialServing];
		}
		return {
			ingredients: nextIngredients,
			servings: nextServings,
			shouldSaveServings: Boolean(payload.initialServing),
		};
	}

	const nextIngredients = ingredients.map(i =>
		i.ingredient === payload.ingredient.ingredient ? payload.ingredient : i
	);
	return {
		ingredients: nextIngredients,
		servings,
		shouldSaveServings: false,
	};
}
