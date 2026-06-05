import type { Ingredient } from "./ingredients-csv";
import type { IngredientServingRow } from "./ingredient-servings-csv";
import {
	getAvailableServings,
	getDefaultPartUnit,
	getNutritionReference,
	resolvePartServing,
} from "./ingredient-serving-resolver";
import type { MealPart } from "./meals-json";
import { calculateServingMacroMultiplier } from "./serving-units";

export function calculatePartMultiplier(
	part: { quantity: number; unit: string; ingredient: string },
	ingredient: Ingredient,
	servingRows: IngredientServingRow[]
): number {
	const serving = resolvePartServing(
		{ ingredient: part.ingredient, quantity: part.quantity, unit: part.unit },
		ingredient,
		servingRows
	);
	const { per } = getNutritionReference(ingredient);
	return calculateServingMacroMultiplier(part.quantity, serving, per);
}

export interface PartUnitControlOptions {
	part: MealPart;
	ingredient: Ingredient | undefined;
	servingRows: IngredientServingRow[];
	onChange: () => void | Promise<void>;
}

export function mountPartUnitControls(
	parent: HTMLElement,
	options: PartUnitControlOptions
): { qtyInput: HTMLInputElement; unitSelect: HTMLSelectElement } {
	const { part, ingredient, servingRows, onChange } = options;
	const host = parent as HTMLElement & { createEl: (...args: unknown[]) => HTMLElement };

	const qtyInput = host.createEl("input", {
		type: "number",
		cls: "part-qty-input",
	}) as HTMLInputElement;
	qtyInput.value = String(part.quantity);
	qtyInput.step = "0.1";
	qtyInput.min = "0";

	const unitSelect = host.createEl("select", { cls: "part-unit-select" }) as HTMLSelectElement & {
		createEl: (...args: unknown[]) => HTMLOptionElement;
		empty: () => void;
	};

	const populateUnits = () => {
		unitSelect.empty();
		if (!ingredient) {
			const opt = unitSelect.createEl("option");
			opt.value = part.unit;
			opt.text = part.unit || "unit";
			unitSelect.disabled = true;
			return;
		}

		const servings = getAvailableServings(ingredient, servingRows);
		const current = part.unit.trim() || getDefaultPartUnit(ingredient, servingRows);

		for (const serving of servings) {
			const opt = unitSelect.createEl("option", { value: serving.id, text: serving.label });
			if (serving.id === current) {
				opt.selected = true;
			}
		}

		if (!servings.some(s => s.id === current) && current) {
			const legacyOpt = unitSelect.createEl("option", { value: current, text: current });
			legacyOpt.selected = true;
		}

		if (!part.unit && unitSelect.value) {
			part.unit = unitSelect.value;
		}
	};

	populateUnits();

	qtyInput.addEventListener("change", async () => {
		part.quantity = parseFloat(qtyInput.value) || 0;
		await onChange();
	});

	unitSelect.addEventListener("change", async () => {
		part.unit = unitSelect.value;
		part.plannedTotal = part.quantity;
		await onChange();
	});

	return { qtyInput, unitSelect };
}

export function getDefaultUnitForIngredient(
	ingredient: Ingredient,
	servingRows: IngredientServingRow[]
): string {
	return getDefaultPartUnit(ingredient, servingRows);
}
