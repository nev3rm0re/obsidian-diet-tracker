import { toLocalDateString } from "./diet-day";

export interface RestockEntry {
	id: string;
	ingredient_id: string;
	quantity: number;
	unit: string;
	restocked_at: string;
	lot_id: string;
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

export function toLocalDateTimeString(date: Date = new Date()): string {
	const datePart = toLocalDateString(date);
	const h = String(date.getHours()).padStart(2, "0");
	const m = String(date.getMinutes()).padStart(2, "0");
	const s = String(date.getSeconds()).padStart(2, "0");
	return `${datePart}T${h}:${m}:${s}`;
}

export function formatRestockWhen(restockedAt: string): string {
	const match = restockedAt.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/);
	if (!match) return restockedAt;
	return `${match[1]} ${match[2]}:${match[3]}`;
}

export function parseRestockLogCSV(content: string): RestockEntry[] {
	const lines = content.trim().split("\n").filter(line => line.trim() && !line.startsWith("#"));
	if (lines.length <= 1) return [];

	const entries: RestockEntry[] = [];

	for (let i = 1; i < lines.length; i++) {
		const parts = parseCSVLine(lines[i]);
		if (parts.length < 1 || !parts[0]) continue;

		entries.push({
			id: parts[0] || "",
			ingredient_id: parts[1] || "",
			quantity: parseNum(parts[2]),
			unit: parts[3] || "",
			restocked_at: parts[4] || "",
			lot_id: parts[5] || "",
			notes: parts[6] || "",
		});
	}

	return entries;
}

export function formatRestockLogCSV(entries: RestockEntry[]): string {
	const header = "id,ingredient_id,quantity,unit,restocked_at,lot_id,notes";
	const rows = entries.map(entry =>
		[
			entry.id,
			entry.ingredient_id,
			entry.quantity,
			entry.unit,
			entry.restocked_at,
			entry.lot_id,
			escapeCsvField(entry.notes),
		].join(",")
	);

	return [header, ...rows].join("\n");
}

export function generateRestockId(): string {
	return `restock-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
}

export function sortRestockNewestFirst(entries: RestockEntry[]): RestockEntry[] {
	return [...entries].sort((a, b) => b.restocked_at.localeCompare(a.restocked_at));
}
