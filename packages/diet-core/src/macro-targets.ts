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

export const NO_MACRO_TARGETS: MacroTargets = {
	kcal: { min: 0, max: null },
	protein: { min: 0, max: null },
	fat: { min: 0, max: null },
	carbs: { min: 0, max: null },
	fiber: { min: 0, max: null },
};
