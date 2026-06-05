import type { BaseUnit, ServingDefinition } from "./serving-units";

export interface IngredientServingRow {
	ingredient: string;
	serving_id: string;
	label: string;
	amount: number;
	base_unit: BaseUnit;
	is_default: boolean;
}

export function servingRowToDefinition(row: IngredientServingRow): ServingDefinition {
	return {
		id: row.serving_id,
		label: row.label,
		amount: row.amount,
		baseUnit: row.base_unit,
		isDefault: row.is_default,
	};
}

export function parseIngredientServingsCSV(content: string): IngredientServingRow[] {
	const lines = content.trim().split("\n");
	if (lines.length <= 1) return [];

	const rows: IngredientServingRow[] = [];

	for (let i = 1; i < lines.length; i++) {
		const line = lines[i].trim();
		if (!line) continue;

		const parts = parseCSVLine(line);
		if (parts.length < 6 || !parts[0] || !parts[1]) continue;

		const amount = parseFloat(parts[3]);
		if (isNaN(amount) || amount <= 0) continue;

		const baseUnit = parts[4]?.toLowerCase();
		if (baseUnit !== "g" && baseUnit !== "ml") continue;

		rows.push({
			ingredient: parts[0],
			serving_id: parts[1],
			label: parts[2] || parts[1],
			amount,
			base_unit: baseUnit,
			is_default: parseBool(parts[5]),
		});
	}

	return rows;
}

export function formatIngredientServingsCSV(rows: IngredientServingRow[]): string {
	const header = "ingredient,serving_id,label,amount,base_unit,is_default";
	const lines = [header];

	for (const row of rows) {
		const label =
			row.label.includes(",") || row.label.includes('"')
				? `"${row.label.replace(/"/g, '""')}"`
				: row.label;

		lines.push([
			row.ingredient,
			row.serving_id,
			label,
			row.amount,
			row.base_unit,
			row.is_default ? "true" : "",
		].join(","));
	}

	return lines.join("\n");
}

export function getServingRowsForIngredient(
	allRows: IngredientServingRow[],
	ingredientId: string
): IngredientServingRow[] {
	return allRows.filter(r => r.ingredient === ingredientId);
}

export function getServingsForIngredientId(
	allRows: IngredientServingRow[],
	ingredientId: string
): ServingDefinition[] {
	return getServingRowsForIngredient(allRows, ingredientId).map(servingRowToDefinition);
}

function parseBool(val: string | undefined): boolean {
	if (!val || !val.trim()) return false;
	const v = val.trim().toLowerCase();
	return v === "true" || v === "1" || v === "yes";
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
