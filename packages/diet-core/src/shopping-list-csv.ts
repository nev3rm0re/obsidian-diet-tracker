import { toLocalDateString } from "./diet-day";

export interface ShoppingListItem {
	id: string;
	ingredient_id: string;
	quantity: number;
	unit: string;
	added_date: string;
	notes: string;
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

function parseNum(val: string | undefined): number {
	if (!val || val.trim() === "") return 0;
	const num = parseFloat(val);
	return isNaN(num) ? 0 : num;
}

function escapeCsvField(value: string): string {
	if (value.includes(",") || value.includes('"') || value.includes("\n")) {
		return `"${value.replace(/"/g, '""')}"`;
	}
	return value;
}

export function parseShoppingListCSV(content: string): ShoppingListItem[] {
	const lines = content.trim().split("\n").filter(line => line.trim() && !line.startsWith("#"));
	if (lines.length <= 1) return [];

	const items: ShoppingListItem[] = [];

	for (let i = 1; i < lines.length; i++) {
		const parts = parseCSVLine(lines[i]);
		if (parts.length < 1 || !parts[0]) continue;

		items.push({
			id: parts[0] || "",
			ingredient_id: parts[1] || "",
			quantity: parseNum(parts[2]),
			unit: parts[3] || "",
			added_date: parts[4] || "",
			notes: parts[5] || "",
		});
	}

	return items;
}

export function formatShoppingListCSV(items: ShoppingListItem[]): string {
	const header = "id,ingredient_id,quantity,unit,added_date,notes";
	const rows = items.map(item =>
		[
			item.id,
			item.ingredient_id,
			item.quantity,
			item.unit,
			item.added_date,
			escapeCsvField(item.notes),
		].join(",")
	);

	return [header, ...rows].join("\n");
}

export function generateShoppingId(): string {
	return `shop-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
}

/** Merge by ingredient_id + unit, or append a new row. */
export function mergeShoppingListItem(
	items: ShoppingListItem[],
	ingredientId: string,
	quantity: number,
	unit: string,
	notes = ""
): ShoppingListItem[] {
	const existing = items.find(i => i.ingredient_id === ingredientId && i.unit === unit);
	if (existing) {
		return items.map(i =>
			i.id === existing.id ? { ...i, quantity: i.quantity + quantity } : i
		);
	}

	return [
		...items,
		{
			id: generateShoppingId(),
			ingredient_id: ingredientId,
			quantity,
			unit,
			added_date: toLocalDateString(new Date()),
			notes,
		},
	];
}
