export interface Ingredient {
	ingredient: string;
	unit: string;
	kcal: number | null;
	protein_g: number | null;
	fat_g: number | null;
	carbs_g: number | null;
	fiber_g: number | null;
	notes: string;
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
			entries.push({
				ingredient: parts[0] || "",
				unit: parts[1] || "",
				kcal: parseNum(parts[2]),
				protein_g: parseNum(parts[3]),
				fat_g: parseNum(parts[4]),
				carbs_g: parseNum(parts[5]),
				fiber_g: parseNum(parts[6]),
				notes: parts[7] || ""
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

export function formatIngredientsCSV(entries: Ingredient[]): string {
	const header = "ingredient,unit,kcal,protein_g,fat_g,carbs_g,fiber_g,notes";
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
			notes
		].join(","));
	}

	return lines.join("\n");
}
