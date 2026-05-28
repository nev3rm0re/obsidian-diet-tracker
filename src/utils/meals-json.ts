// Meal Planner Data Types and JSON Utilities

import { migrateDayPlan } from "./meals-migration";

export interface MealPart {
	ingredient: string;
	quantity: number;
	unit: string;
	plannedTotal?: number;
}

export interface SlotEntry {
	id: string;
	type: "ingredient" | "meal";
	name: string;
	templateId?: string;
	parts: MealPart[];
	show: boolean;
}

/** @deprecated Legacy shape — migrated to SlotEntry on load */
export interface Meal {
	id: string;
	name: string;
	show: boolean;
	parts: MealPart[];
}

export interface MealSlot {
	id: string;
	name: string;
	status: "planned" | "logged";
	plannedTime?: string;
	loggedAt?: string;
	entries: SlotEntry[];
	/** @deprecated Legacy — removed after migration */
	meals?: Meal[];
}

export type DayType = "rest" | "training";

export interface StoredTargets {
	phase: string;
	kcal: { min: number; max: number | null };
	protein: { min: number; max: number | null };
	fat: { min: number; max: number | null };
	carbs: { min: number; max: number | null };
	fiber: { min: number; max: number | null };
}

export interface DayPlan {
	date: string;
	dayType: DayType;
	slots: MealSlot[];
	storedTargets?: StoredTargets;
}

export interface MealTemplate {
	id: string;
	name: string;
	parts: MealPart[];
}

export interface MealTemplatesData {
	templates: MealTemplate[];
}

export function generateId(): string {
	return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

export function createEmptyDayPlan(date: string, dayType: DayType = "rest"): DayPlan {
	return {
		date,
		dayType,
		slots: []
	};
}

export function createMealSlot(name: string, plannedTime?: string): MealSlot {
	return {
		id: generateId(),
		name,
		status: "planned",
		plannedTime,
		entries: []
	};
}

export function createMealPart(ingredient: string, quantity: number, unit: string): MealPart {
	return { ingredient, quantity, unit, plannedTotal: quantity };
}

export function normalizePart(part: MealPart): MealPart {
	return {
		...part,
		plannedTotal: part.plannedTotal ?? part.quantity
	};
}

export function createSlotEntry(
	type: "ingredient" | "meal",
	name: string,
	parts: MealPart[],
	templateId?: string
): SlotEntry {
	return {
		id: generateId(),
		type,
		name,
		templateId,
		show: true,
		parts: parts.map(normalizePart)
	};
}

export function entryFromIngredient(
	ingredientId: string,
	quantity: number,
	unit: string,
	displayName?: string
): SlotEntry {
	return createSlotEntry(
		"ingredient",
		displayName || ingredientId.replace(/_/g, " "),
		[createMealPart(ingredientId, quantity, unit)]
	);
}

export function entryFromMealName(name: string, parts: MealPart[] = []): SlotEntry {
	return createSlotEntry("meal", name, parts);
}

export function entryFromTemplate(template: MealTemplate): SlotEntry {
	return createSlotEntry(
		"meal",
		template.name,
		template.parts.map(p => ({ ...p })),
		template.id
	);
}

/** @deprecated Use entryFromTemplate */
export function mealFromTemplate(template: MealTemplate): Meal {
	return {
		id: generateId(),
		name: template.name,
		show: true,
		parts: template.parts.map(p => ({ ...p }))
	};
}

export function createMeal(name: string, parts: MealPart[] = []): Meal {
	return {
		id: generateId(),
		name,
		show: true,
		parts
	};
}

export function getSlotEntries(slot: MealSlot): SlotEntry[] {
	return slot.entries ?? [];
}

export function entryHasRemaining(entry: SlotEntry): boolean {
	return entry.parts.some(p => p.quantity > 0);
}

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
	const cleaned: DayPlan = {
		...plan,
		slots: plan.slots.map(slot => {
			const { meals, ...rest } = slot as MealSlot & { meals?: Meal[] };
			return rest;
		})
	};
	return JSON.stringify(cleaned, null, 2);
}

export function parseMealTemplates(content: string): MealTemplatesData {
	try {
		const data = JSON.parse(content);
		if (Array.isArray(data.templates)) {
			return data as MealTemplatesData;
		}
		return { templates: [] };
	} catch {
		return { templates: [] };
	}
}

export function formatMealTemplates(data: MealTemplatesData): string {
	return JSON.stringify(data, null, 2);
}

export function createMealTemplate(name: string, parts: MealPart[]): MealTemplate {
	return {
		id: generateId(),
		name,
		parts: [...parts]
	};
}
