// Meal Planner Data Types and JSON Utilities

import { migrateDayPlan } from "./meals-migration";
import { migrateLegacyPartUnit } from "./part-unit-migration";
import type { IngredientServingRow } from "./ingredient-servings-csv";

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
	/** Meal count multiplier for macros; part quantities are per single serving. */
	servings?: number;
}

export interface MealSlot {
	id: string;
	name: string;
	status: "planned" | "logged";
	plannedTime?: string;
	loggedAt?: string;
	entries: SlotEntry[];
	/** Logged ad-hoc slot from Quick log; subsequent quick logs append here. */
	quickLog?: boolean;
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
	meta?: { servingsMultiplierV2?: boolean };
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

/** Local time as HH:mm for meal slot plannedTime (matches HTML time input). */
export function formatLocalTimeHHmm(date: Date = new Date()): string {
	const hours = String(date.getHours()).padStart(2, "0");
	const minutes = String(date.getMinutes()).padStart(2, "0");
	return `${hours}:${minutes}`;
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

export function normalizePart(part: MealPart, servingRows: IngredientServingRow[] = []): MealPart {
	const migrated = migrateLegacyPartUnit(part, servingRows);
	return {
		...migrated,
		plannedTotal: migrated.plannedTotal ?? migrated.quantity,
	};
}

/** Multiply all part quantities (and planned totals) by factor. */
export function scaleMealParts(parts: MealPart[], factor: number): MealPart[] {
	if (factor === 1) return parts.map(p => normalizePart({ ...p }));
	return parts.map(p => {
		const quantity = p.quantity * factor;
		const plannedTotal = (p.plannedTotal ?? p.quantity) * factor;
		return normalizePart({ ...p, quantity, plannedTotal });
	});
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
		parts: parts.map(p => normalizePart(p))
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

export function entryFromTemplate(template: MealTemplate, servings = 1): SlotEntry {
	const entry = createSlotEntry(
		"meal",
		template.name,
		template.parts.map(p => ({ ...p })),
		template.id
	);
	entry.servings = servings;
	return entry;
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
			const copy = { ...slot };
			delete (copy as { meals?: unknown }).meals;
			return copy;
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
