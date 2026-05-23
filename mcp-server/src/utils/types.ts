// Shared types for Diet Tracker MCP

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

export interface Macros {
	kcal: number;
	protein: number;
	fat: number;
	carbs: number;
	fiber: number;
}

export interface MacroTarget {
	min: number;
	max: number | null;
}

export interface MacroTargets {
	kcal: MacroTarget;
	protein: MacroTarget;
	fat: MacroTarget;
	carbs: MacroTarget;
	fiber: MacroTarget;
}

export interface TargetPhase {
	startDate: string;
	endDate: string | null;
	phase: string;
	dayType: DayType;
	targets: MacroTargets;
}

export interface WeightEntry {
	date: string;
	weight_kg: number;
	time: string;
	notes: string;
}

export interface InventoryItem {
	item: string;
	quantity: number | null;
	unit: string;
	notes: string;
}
