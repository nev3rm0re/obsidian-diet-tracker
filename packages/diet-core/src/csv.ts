export interface WeightEntry {
	date: string;
	weight_kg: number;
	time: string;
	notes: string;
}

export function parseWeightCSV(content: string): WeightEntry[] {
	const lines = content.trim().split("\n");
	if (lines.length <= 1) return [];

	const entries: WeightEntry[] = [];

	for (let i = 1; i < lines.length; i++) {
		const line = lines[i].trim();
		if (!line) continue;

		const parts = parseCSVLine(line);
		if (parts.length >= 2) {
			entries.push({
				date: parts[0] || "",
				weight_kg: parseFloat(parts[1]) || 0,
				time: parts[2] || "protocol",
				notes: parts[3] || ""
			});
		}
	}

	entries.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

	return entries;
}

function parseCSVLine(line: string): string[] {
	const result: string[] = [];
	let current = "";
	let inQuotes = false;

	for (let i = 0; i < line.length; i++) {
		const char = line[i];
		
		if (char === '"') {
			inQuotes = !inQuotes;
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

export function formatWeightCSV(entries: WeightEntry[]): string {
	const header = "date,weight_kg,time,notes,";
	const lines = [header];

	for (const entry of entries) {
		const notes = entry.notes.includes(",") ? `"${entry.notes}"` : entry.notes;
		lines.push(`${entry.date},${entry.weight_kg},${entry.time},${notes},`);
	}

	return lines.join("\n");
}
