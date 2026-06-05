// Serving units — global base units (g/ml), per-ingredient servings, nutrition normalization

export type BaseUnit = "g" | "ml";

/** Macros in DB are always stored per this amount of the nutrition base unit. */
export const NUTRITION_STANDARD_AMOUNT = 100;

export interface MacroValues {
	kcal: number | null;
	protein_g: number | null;
	fat_g: number | null;
	carbs_g: number | null;
	fiber_g: number | null;
}

export interface ServingDefinition {
	id: string;
	label: string;
	/** How many base units (g or ml) one unit of this serving equals. */
	amount: number;
	baseUnit: BaseUnit;
	isDefault?: boolean;
	/** Built-in shared unit — not stored per ingredient in CSV. */
	global?: boolean;
}

/** Shared across all ingredients; only the matching base is offered per ingredient. */
export const GLOBAL_SERVINGS: readonly ServingDefinition[] = [
	{ id: "g", label: "g", amount: 1, baseUnit: "g", global: true },
	{ id: "ml", label: "ml", amount: 1, baseUnit: "ml", global: true },
];

export function getGlobalServing(baseUnit: BaseUnit): ServingDefinition {
	const serving = GLOBAL_SERVINGS.find(s => s.baseUnit === baseUnit);
	if (!serving) throw new Error(`Unknown base unit: ${baseUnit}`);
	return serving;
}

export function getServingsForIngredient(
	nutritionBase: BaseUnit,
	customServings: ServingDefinition[]
): ServingDefinition[] {
	const globalServing = getGlobalServing(nutritionBase);
	const seen = new Set<string>();
	const result: ServingDefinition[] = [];

	for (const serving of [...customServings, globalServing]) {
		if (serving.baseUnit !== nutritionBase || seen.has(serving.id)) continue;
		seen.add(serving.id);
		result.push(serving);
	}

	return result;
}

export function findServing(
	servings: ServingDefinition[],
	servingId: string
): ServingDefinition | undefined {
	return servings.find(s => s.id === servingId);
}

export function resolveServing(
	nutritionBase: BaseUnit,
	customServings: ServingDefinition[],
	servingId: string | undefined,
	defaultServingId?: string
): ServingDefinition {
	const all = getServingsForIngredient(nutritionBase, customServings);
	if (servingId) {
		const match = findServing(all, servingId);
		if (match) return match;
	}
	if (defaultServingId) {
		const match = findServing(all, defaultServingId);
		if (match) return match;
	}
	const defaultCustom = customServings.find(s => s.isDefault);
	if (defaultCustom) return defaultCustom;
	return getGlobalServing(nutritionBase);
}

/** Scale macros entered for `referenceAmount` to per `standardAmount` of the same base unit. */
export function normalizeMacrosToStandardBase(
	macros: MacroValues,
	referenceAmount: number,
	standardAmount: number = NUTRITION_STANDARD_AMOUNT
): MacroValues {
	if (referenceAmount <= 0) {
		throw new Error("Reference amount must be greater than 0");
	}
	const factor = standardAmount / referenceAmount;
	return scaleMacros(macros, factor);
}

function scaleMacros(macros: MacroValues, factor: number): MacroValues {
	const scale = (value: number | null): number | null =>
		value === null ? null : value * factor;

	return {
		kcal: scale(macros.kcal),
		protein_g: scale(macros.protein_g),
		fat_g: scale(macros.fat_g),
		carbs_g: scale(macros.carbs_g),
		fiber_g: scale(macros.fiber_g),
	};
}

export function toBaseQuantity(
	quantity: number,
	serving: ServingDefinition
): { amount: number; unit: BaseUnit } {
	return { amount: quantity * serving.amount, unit: serving.baseUnit };
}

export function formatBaseEquivalent(quantity: number, serving: ServingDefinition): string {
	const { amount, unit } = toBaseQuantity(quantity, serving);
	const rounded = unit === "ml" ? Math.round(amount) : Math.round(amount * 10) / 10;
	return `${rounded} ${unit}`;
}

/** Multiplier for ingredient macros stored per `nutritionPer` of base unit. */
export function calculateServingMacroMultiplier(
	partQuantity: number,
	serving: ServingDefinition,
	nutritionPer: number = NUTRITION_STANDARD_AMOUNT
): number {
	const { amount } = toBaseQuantity(partQuantity, serving);
	return amount / nutritionPer;
}

export function legacyUnitString(nutritionBase: BaseUnit, nutritionPer: number): string {
	return `${nutritionPer}${nutritionBase}`;
}

export function inferNutritionBaseFromLegacyUnit(unit: string): BaseUnit {
	const lower = unit.toLowerCase();
	if (lower.includes("ml") || lower.includes("l")) return "ml";
	return "g";
}

export interface ParsedLegacyUnit {
	referenceAmount: number;
	baseUnit: BaseUnit;
}

/** Best-effort parse of legacy `unit` column for migration / backward compat. */
export function parseLegacyUnit(unit: string): ParsedLegacyUnit {
	const lower = unit.toLowerCase();

	const weightInName = lower.match(/_(\d+(?:\.\d+)?)\s*(g|ml)\b/);
	if (weightInName) {
		return {
			referenceAmount: parseFloat(weightInName[1]),
			baseUnit: weightInName[2] as BaseUnit,
		};
	}

	const standard = lower.match(/^(\d+(?:\.\d+)?)\s*(g|ml)$/);
	if (standard) {
		return {
			referenceAmount: parseFloat(standard[1]),
			baseUnit: standard[2] as BaseUnit,
		};
	}

	const parenWeight = lower.match(/\(?~?(\d+(?:\.\d+)?)\s*(g|ml)\b/);
	if (parenWeight) {
		return {
			referenceAmount: parseFloat(parenWeight[1]),
			baseUnit: parenWeight[2] as BaseUnit,
		};
	}

	const leadingNumber = lower.match(/^(\d+(?:\.\d+)?)/);
	if (leadingNumber) {
		return {
			referenceAmount: parseFloat(leadingNumber[1]),
			baseUnit: inferNutritionBaseFromLegacyUnit(unit),
		};
	}

	return {
		referenceAmount: NUTRITION_STANDARD_AMOUNT,
		baseUnit: inferNutritionBaseFromLegacyUnit(unit),
	};
}
