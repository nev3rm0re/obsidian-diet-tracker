// Meal Planner Data Types and JSON Utilities

export interface MealPart {
	ingredient: string;
	quantity: number;
	unit: string;
}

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
	meals: Meal[];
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
		meals: []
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

export function createMealPart(ingredient: string, quantity: number, unit: string): MealPart {
	return { ingredient, quantity, unit };
}

export function parseDayPlan(content: string): DayPlan | null {
	try {
		const data = JSON.parse(content);
		if (data.date && Array.isArray(data.slots)) {
			return {
				date: data.date,
				dayType: data.dayType || "rest",
				slots: data.slots
			} as DayPlan;
		}
		return null;
	} catch {
		return null;
	}
}

export function formatDayPlan(plan: DayPlan): string {
	return JSON.stringify(plan, null, 2);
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

export function mealFromTemplate(template: MealTemplate): Meal {
	return {
		id: generateId(),
		name: template.name,
		show: true,
		parts: template.parts.map(p => ({ ...p }))
	};
}
