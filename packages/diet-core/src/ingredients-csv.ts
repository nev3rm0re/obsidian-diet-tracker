import type { BaseUnit } from "./serving-units";
import { inferNutritionBaseFromLegacyUnit, NUTRITION_STANDARD_AMOUNT } from "./serving-units";
import { normalizeIngredient } from "./ingredient-normalize";

export interface Ingredient {
	ingredient: string;
	/** Human-readable name in UI; falls back to formatted id when empty. */
	display_name?: string;
	/** Legacy display string; new rows use `100g` / `100ml`. */
	unit: string;
	kcal: number | null;
	protein_g: number | null;
	fat_g: number | null;
	carbs_g: number | null;
	fiber_g: number | null;
	notes: string;
	skip_use_first: boolean;
	/** Canonical nutrition base — macros in CSV are per `nutrition_per` of this unit. */
	nutrition_base?: BaseUnit;
	nutrition_per?: number;
	/** Custom serving id (from ingredient-servings.csv) or global `g` / `ml`. */
	default_serving_id?: string;
	/** Alcohol by volume (%), for ml-based liquids only. */
	abv_pct?: number | null;
}

export function getIngredientNutritionBase(ingredient: Ingredient): BaseUnit {
	return ingredient.nutrition_base ?? inferNutritionBaseFromLegacyUnit(ingredient.unit);
}

export function getIngredientNutritionPer(ingredient: Ingredient): number {
	return ingredient.nutrition_per ?? NUTRITION_STANDARD_AMOUNT;
}

export function parseIngredientsCSV(content: string): Ingredient[] {
	const lines = content.trim().split("\n");
	if (lines.length <= 1) return [];

	const entries: Ingredient[] = [];

	for (let i = 1; i < lines.length; i++) {
		const line = lines[i].trim();
		if (!line) continue;

		const parts = parseCSVLine(line);
		if (parts.length >= 1 && parts[0]) {
			const entry = normalizeIngredient({
				ingredient: parts[0] || "",
				unit: parts[1] || "",
				kcal: parseNum(parts[2]),
				protein_g: parseNum(parts[3]),
				fat_g: parseNum(parts[4]),
				carbs_g: parseNum(parts[5]),
				fiber_g: parseNum(parts[6]),
				notes: parts[7] || "",
				skip_use_first: parts.length >= 9 ? parseBool(parts[8]) : false,
				nutrition_base: parseBaseUnit(parts[9]),
				nutrition_per: parseNum(parts[10]) ?? undefined,
				default_serving_id: parts[11]?.trim() || undefined,
				abv_pct: parseNum(parts[12]),
				display_name: parts[13]?.trim() || undefined,
			}, parts);
			entries.push(entry);
		}
	}

	return entries;
}

function parseNum(val: string | undefined): number | null {
	if (!val || val.trim() === "") return null;
	const num = parseFloat(val);
	return isNaN(num) ? null : num;
}

function parseBool(val: string | undefined): boolean {
	if (!val || !val.trim()) return false;
	const v = val.trim().toLowerCase();
	return v === "true" || v === "1" || v === "yes";
}

function parseBaseUnit(val: string | undefined): BaseUnit | undefined {
	if (!val || !val.trim()) return undefined;
	const v = val.trim().toLowerCase();
	if (v === "g" || v === "ml") return v;
	return undefined;
}

function parseCSVLine(line: string): string[] {
	const result: string[] = [];
	let current = "";
	let inQuotes = false;

	for (let i = 0; i < line.length; i++) {
		const char = line[i];
		
		if (char === '"') {
			if (inQuotes && line[i + 1] === '"') {
				current += '"';
				i++;
			} else {
				inQuotes = !inQuotes;
			}
		} else if (char === "," && !inQuotes) {
			result.push(current.trim());
			current = "";
		} else {
			current += char;
		}
	}
	result.push(current.trim());

	return result;
}

export function formatIngredientsCSV(entries: Ingredient[]): string {
	const header = "ingredient,unit,kcal,protein_g,fat_g,carbs_g,fiber_g,notes,skip_use_first,nutrition_base,nutrition_per,default_serving_id,abv_pct,display_name";
	const lines = [header];

	for (const entry of entries) {
		const notes = entry.notes.includes(",") || entry.notes.includes('"') || entry.notes.includes("\n")
			? `"${entry.notes.replace(/"/g, '""')}"` 
			: entry.notes;
		
		lines.push([
			entry.ingredient,
			entry.unit,
			entry.kcal ?? "",
			entry.protein_g ?? "",
			entry.fat_g ?? "",
			entry.carbs_g ?? "",
			entry.fiber_g ?? "",
			notes,
			entry.skip_use_first ? "true" : "",
			entry.nutrition_base ?? "",
			entry.nutrition_per ?? "",
			entry.default_serving_id ?? "",
			entry.abv_pct ?? "",
			entry.display_name ?? "",
		].join(","));
	}

	return lines.join("\n");
}
