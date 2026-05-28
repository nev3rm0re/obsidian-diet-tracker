import { migrateDayPlan } from "./meals-migration.js";
import type {
	Ingredient, DayPlan, TargetPhase, WeightEntry, InventoryItem, MacroTargets, DayType
} from "./types.js";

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

function parseBool(val: string | undefined): boolean {
	if (!val || !val.trim()) return false;
	const v = val.trim().toLowerCase();
	return v === "true" || v === "1" || v === "yes";
}

// Ingredients CSV
export function parseIngredientsCSV(content: string): Ingredient[] {
	const lines = content.split("\n").filter(line => line.trim() && !line.startsWith("#"));
	if (lines.length < 2) return [];

	const ingredients: Ingredient[] = [];

	for (let i = 1; i < lines.length; i++) {
		const values = parseCSVLine(lines[i]);
		if (values.length < 8) continue;

		const [ingredient, unit, kcal, protein_g, fat_g, carbs_g, fiber_g, notes] = values;

		const parseNum = (val: string | undefined): number | null => {
			if (!val || !val.trim()) return null;
			const num = parseFloat(val);
			return isNaN(num) ? null : num;
		};

		const parseBaseUnit = (val: string | undefined): "g" | "ml" | undefined => {
			if (!val || !val.trim()) return undefined;
			const v = val.trim().toLowerCase();
			if (v === "g" || v === "ml") return v;
			return undefined;
		};

		ingredients.push({
			ingredient,
			unit,
			kcal: kcal ? parseFloat(kcal) : null,
			protein_g: protein_g ? parseFloat(protein_g) : null,
			fat_g: fat_g ? parseFloat(fat_g) : null,
			carbs_g: carbs_g ? parseFloat(carbs_g) : null,
			fiber_g: fiber_g ? parseFloat(fiber_g) : null,
			notes: notes || "",
			skip_use_first: values.length >= 9 ? parseBool(values[8]) : false,
			nutrition_base: values.length >= 10 ? parseBaseUnit(values[9]) : undefined,
			nutrition_per: values.length >= 11 ? parseNum(values[10]) ?? undefined : undefined,
			default_serving_id: values.length >= 12 ? values[11]?.trim() || undefined : undefined,
			abv_pct: values.length >= 13 ? parseNum(values[12]) : undefined,
		});
	}

	return ingredients;
}

export function formatIngredientsCSV(ingredients: Ingredient[]): string {
	const header = "ingredient,unit,kcal,protein_g,fat_g,carbs_g,fiber_g,notes,skip_use_first";
	const rows = ingredients.map(i => {
		const notes = (i.notes || "").replace(/"/g, '""');
		return [
			`"${i.ingredient}"`,
			i.unit,
			i.kcal ?? "",
			i.protein_g ?? "",
			i.fat_g ?? "",
			i.carbs_g ?? "",
			i.fiber_g ?? "",
			`"${notes}"`,
			i.skip_use_first ? "true" : ""
		].join(",");
	});
	return [header, ...rows].join("\n");
}

// Day Plan JSON
export function parseDayPlan(content: string): DayPlan | null {
	try {
		const data = JSON.parse(content);
		if (data.date && Array.isArray(data.slots)) {
			return migrateDayPlan({
				date: data.date,
				dayType: data.dayType || "rest",
				slots: data.slots,
				storedTargets: data.storedTargets
			});
		}
		return null;
	} catch {
		return null;
	}
}

export function formatDayPlan(plan: DayPlan): string {
	const cleaned = {
		...plan,
		slots: plan.slots.map(slot => {
			const { meals, ...rest } = slot as typeof slot & { meals?: unknown };
			return rest;
		})
	};
	return JSON.stringify(cleaned, null, 2);
}

// Targets CSV
export function parseTargetsCSV(content: string): TargetPhase[] {
	const lines = content.split("\n").filter(line => line.trim() && !line.startsWith("#"));
	if (lines.length < 2) return [];

	const phases: TargetPhase[] = [];

	for (let i = 1; i < lines.length; i++) {
		const values = parseCSVLine(lines[i]);
		if (values.length < 14) continue;

		const [
			startDate, endDate, phase, dayType,
			kcalMin, kcalMax, proteinMin, proteinMax,
			fatMin, fatMax, carbsMin, carbsMax,
			fiberMin, fiberMax
		] = values;

		phases.push({
			startDate,
			endDate: endDate || null,
			phase,
			dayType: dayType as DayType,
			targets: {
				kcal: { min: Number(kcalMin) || 0, max: kcalMax ? Number(kcalMax) : null },
				protein: { min: Number(proteinMin) || 0, max: proteinMax ? Number(proteinMax) : null },
				fat: { min: Number(fatMin) || 0, max: fatMax ? Number(fatMax) : null },
				carbs: { min: Number(carbsMin) || 0, max: carbsMax ? Number(carbsMax) : null },
				fiber: { min: Number(fiberMin) || 0, max: fiberMax ? Number(fiberMax) : null },
			}
		});
	}

	return phases;
}

export function formatTargetsCSV(phases: TargetPhase[]): string {
	const header = "start_date,end_date,phase,day_type,kcal_min,kcal_max,protein_min,protein_max,fat_min,fat_max,carbs_min,carbs_max,fiber_min,fiber_max";
	
	const rows = phases.map(p => {
		const t = p.targets;
		return [
			p.startDate,
			p.endDate || "",
			p.phase,
			p.dayType,
			t.kcal.min,
			t.kcal.max ?? "",
			t.protein.min,
			t.protein.max ?? "",
			t.fat.min,
			t.fat.max ?? "",
			t.carbs.min,
			t.carbs.max ?? "",
			t.fiber.min,
			t.fiber.max ?? ""
		].join(",");
	});

	return [header, ...rows].join("\n");
}

export function findActiveTargets(
	phases: TargetPhase[], 
	date: string, 
	dayType: DayType
): MacroTargets | null {
	const matchingPhases = phases
		.filter(p => p.dayType === dayType)
		.filter(p => p.startDate <= date)
		.filter(p => !p.endDate || p.endDate >= date)
		.sort((a, b) => b.startDate.localeCompare(a.startDate));

	return matchingPhases.length > 0 ? matchingPhases[0].targets : null;
}

export function findActivePhase(phases: TargetPhase[], date: string): TargetPhase | null {
	const matchingPhases = phases
		.filter(p => p.startDate <= date)
		.filter(p => !p.endDate || p.endDate >= date)
		.sort((a, b) => b.startDate.localeCompare(a.startDate));

	return matchingPhases.length > 0 ? matchingPhases[0] : null;
}

// Weights CSV
export function parseWeightsCSV(content: string): WeightEntry[] {
	const lines = content.split("\n").filter(line => line.trim() && !line.startsWith("#"));
	if (lines.length < 2) return [];

	const entries: WeightEntry[] = [];

	for (let i = 1; i < lines.length; i++) {
		const values = parseCSVLine(lines[i]);
		if (values.length < 2) continue;

		const [date, weight_kg, time, notes] = values;
		entries.push({
			date,
			weight_kg: parseFloat(weight_kg),
			time: time || "protocol",
			notes: notes || ""
		});
	}

	return entries;
}

export function formatWeightsCSV(entries: WeightEntry[]): string {
	const header = "date,weight_kg,time,notes";
	const rows = entries.map(e => 
		`${e.date},${e.weight_kg},${e.time},"${(e.notes || "").replace(/"/g, '""')}"`
	);
	return [header, ...rows].join("\n");
}

// Inventory CSV
export function parseInventoryCSV(content: string): InventoryItem[] {
	const lines = content.split("\n").filter(line => line.trim() && !line.startsWith("#"));
	if (lines.length < 2) return [];

	const items: InventoryItem[] = [];

	for (let i = 1; i < lines.length; i++) {
		const values = parseCSVLine(lines[i]);
		if (values.length < 3) continue;

		const [item, quantity, unit, notes] = values;
		items.push({
			item,
			quantity: quantity ? parseFloat(quantity) : null,
			unit: unit || "",
			notes: notes || ""
		});
	}

	return items;
}

export function formatInventoryCSV(items: InventoryItem[]): string {
	const header = "item,quantity,unit,notes";
	const rows = items.map(i => 
		`"${i.item}",${i.quantity ?? ""},${i.unit},"${(i.notes || "").replace(/"/g, '""')}"`
	);
	return [header, ...rows].join("\n");
}
