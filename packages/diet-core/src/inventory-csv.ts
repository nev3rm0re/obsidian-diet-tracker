export interface InventoryItem {
	item: string;
	quantity: number | null;
	unit: string;
	notes: string;
}

/** Flat CSV import source for Inventory → lots (fixed path; not a plugin setting). */
export const INVENTORY_CSV_IMPORT_PATH = "Persona/Diet/inventory.csv";

export function parseInventoryCSV(content: string): InventoryItem[] {
	const lines = content.trim().split("\n");
	if (lines.length <= 1) return [];

	const entries: InventoryItem[] = [];

	for (let i = 1; i < lines.length; i++) {
		const line = lines[i].trim();
		if (!line) continue;

		const parts = parseCSVLine(line);
		if (parts.length >= 1 && parts[0]) {
			entries.push({
				item: parts[0] || "",
				quantity: parseNum(parts[1]),
				unit: parts[2] || "",
				notes: parts[3] || ""
			});
		}
	}

	return entries;
}

function parseNum(val: string | undefined): number | null {
	if (!val || val.trim() === "") return null;
	const num = parseFloat(val);
	return isNaN(num) ? null : num;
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

export function formatInventoryCSV(entries: InventoryItem[]): string {
	const header = "item,quantity,unit,notes";
	const lines = [header];

	for (const entry of entries) {
		const notes = entry.notes.includes(",") || entry.notes.includes('"') || entry.notes.includes("\n")
			? `"${entry.notes.replace(/"/g, '""')}"` 
			: entry.notes;
		
		lines.push([
			entry.item,
			entry.quantity ?? "",
			entry.unit,
			notes
		].join(","));
	}

	return lines.join("\n");
}
