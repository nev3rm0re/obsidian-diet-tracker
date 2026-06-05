import { type MacroTargets, type MacroTarget } from "./macro-targets";

export interface TargetPhase {
	startDate: string;
	endDate: string | null;  // null = currently active
	phase: string;
	dayType: "rest" | "training";
	targets: MacroTargets;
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
			dayType: dayType as "rest" | "training",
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
	dayType: "rest" | "training"
): MacroTargets | null {
	const matchingPhases = phases
		.filter(p => p.dayType === dayType)
		.filter(p => p.startDate <= date)
		.filter(p => !p.endDate || p.endDate >= date)
		.sort((a, b) => b.startDate.localeCompare(a.startDate));

	return matchingPhases.length > 0 ? matchingPhases[0].targets : null;
}

export function findActivePhaseRow(phases: TargetPhase[], date: string): TargetPhase | null {
	const matchingPhases = phases
		.filter(p => p.startDate <= date)
		.filter(p => !p.endDate || p.endDate >= date)
		.sort((a, b) => b.startDate.localeCompare(a.startDate));

	return matchingPhases.length > 0 ? matchingPhases[0] : null;
}

export function findActivePhase(phases: TargetPhase[], date: string): string | null {
	return findActivePhaseRow(phases, date)?.phase ?? null;
}

export function createDefaultTargetPhases(): TargetPhase[] {
	const today = new Date().toISOString().split("T")[0];
	return [
		{
			startDate: today,
			endDate: null,
			phase: "Default",
			dayType: "rest",
			targets: {
				kcal: { min: 3300, max: 3300 },
				protein: { min: 180, max: 220 },
				fat: { min: 75, max: 95 },
				carbs: { min: 410, max: null },
				fiber: { min: 35, max: 45 },
			}
		},
		{
			startDate: today,
			endDate: null,
			phase: "Default",
			dayType: "training",
			targets: {
				kcal: { min: 3800, max: 3800 },
				protein: { min: 180, max: 220 },
				fat: { min: 75, max: 95 },
				carbs: { min: 540, max: null },
				fiber: { min: 35, max: 45 },
			}
		}
	];
}
