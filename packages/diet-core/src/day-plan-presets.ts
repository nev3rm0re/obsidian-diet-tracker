import {
	createMealSlot,
	entryFromTemplate,
	generateId,
	type DayPlan,
	type MealSlot,
	type MealTemplate,
	type SlotEntry,
} from "./meals-json";

export interface DayPlanPresetSlot {
	name: string;
	plannedTime?: string;
	entries: Array<{
		type: "ingredient" | "meal";
		name: string;
		templateId?: string;
		templateName?: string;
		parts: Array<{ ingredient: string; quantity: number; unit: string }>;
	}>;
}

export interface DayPlanPreset {
	id: string;
	name: string;
	dayType: "rest" | "training";
	slots: DayPlanPresetSlot[];
}

export interface DayPlanPresetsData {
	presets: DayPlanPreset[];
}

export function parseDayPlanPresets(content: string): DayPlanPresetsData {
	try {
		const parsed = JSON.parse(content) as DayPlanPresetsData;
		return { presets: parsed.presets ?? [] };
	} catch {
		return { presets: [] };
	}
}

export function formatDayPlanPresets(data: DayPlanPresetsData): string {
	return JSON.stringify(data, null, 2);
}

function cloneEntryFromPreset(
	entry: DayPlanPresetSlot["entries"][0],
	templates: MealTemplate[]
): SlotEntry {
	if (entry.templateName) {
		const template = templates.find(
			t => t.name.toLowerCase() === entry.templateName!.toLowerCase()
		);
		if (template) {
			return entryFromTemplate(template);
		}
	}

	return {
		id: generateId(),
		type: entry.type,
		name: entry.name,
		templateId: entry.templateId,
		parts: entry.parts.map(p => ({ ...p })),
		show: true,
	};
}

export interface ApplyDayPlanPresetResult {
	plan: DayPlan;
	addedSlotNames: string[];
	errors: string[];
}

/** Insert preset planned slots into a day plan (does not remove existing slots). */
export function applyDayPlanPreset(
	plan: DayPlan,
	preset: DayPlanPreset,
	templates: MealTemplate[],
	replaceExisting = false
): ApplyDayPlanPresetResult {
	const updated = JSON.parse(JSON.stringify(plan)) as DayPlan;
	const errors: string[] = [];
	const addedSlotNames: string[] = [];

	if (replaceExisting) {
		updated.slots = updated.slots.filter(s => s.status === "logged");
	}

	updated.dayType = preset.dayType;

	for (const presetSlot of preset.slots) {
		const slot: MealSlot = createMealSlot(presetSlot.name, presetSlot.plannedTime);
		for (const entryDef of presetSlot.entries) {
			try {
				slot.entries.push(cloneEntryFromPreset(entryDef, templates));
			} catch (e) {
				errors.push(`Failed to add entry ${entryDef.name}: ${e}`);
			}
		}
		updated.slots.push(slot);
		addedSlotNames.push(presetSlot.name);
	}

	updated.slots.sort((a, b) => {
		const ta = a.plannedTime ?? "99:99";
		const tb = b.plannedTime ?? "99:99";
		return ta.localeCompare(tb);
	});

	return { plan: updated, addedSlotNames, errors };
}

export function createDefaultDayPlanPresets(): DayPlanPresetsData {
	return {
		presets: [
			{
				id: "preset-rest",
				name: "Rest day",
				dayType: "rest",
				slots: [],
			},
			{
				id: "preset-training",
				name: "Training day",
				dayType: "training",
				slots: [],
			},
		],
	};
}
