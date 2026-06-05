import type { MacroTarget } from "./macro-targets";

export interface MacroCalorieInput {
	kcal: number | null;
	protein_g: number | null;
	fat_g: number | null;
	carbs_g: number | null;
}

export interface MacroCalorieCheck {
	complete: boolean;
	expectedKcal: number | null;
	ok: boolean;
	message: string | null;
}

/** Parse a macro input: empty → null, "0" → 0. */
export function parseOptionalMacroInput(value: string): number | null {
	if (value.trim() === "") return null;
	const parsed = parseFloat(value);
	return isNaN(parsed) ? null : parsed;
}

/** kcal band from protein / fat / carb min–max targets (4/4/9). Fiber ignored. */
export function kcalBandFromPFC(
	protein: MacroTarget,
	fat: MacroTarget,
	carbs: MacroTarget
): { minKcal: number; maxKcal: number | null } {
	const minKcal = protein.min * 4 + carbs.min * 4 + fat.min * 9;
	if (protein.max === null || fat.max === null || carbs.max === null) {
		return { minKcal, maxKcal: null };
	}
	const maxKcal = protein.max * 4 + carbs.max * 4 + fat.max * 9;
	return { minKcal, maxKcal };
}

export function formatKcalBandFromPFC(minKcal: number, maxKcal: number | null): string {
	const min = Math.round(minKcal);
	if (maxKcal === null) return `${min}+ kcal`;
	const max = Math.round(maxKcal);
	if (min === max) return `${min} kcal`;
	return `${min}–${max} kcal`;
}

/** Soft check: kcal ≈ P×4 + C×4 + F×9. Fiber is ignored. Runs only when kcal, P, F, C are all set. */
export function checkMacroCalories(macros: MacroCalorieInput): MacroCalorieCheck {
	const { kcal, protein_g, fat_g, carbs_g } = macros;
	const complete =
		kcal !== null &&
		protein_g !== null &&
		fat_g !== null &&
		carbs_g !== null;

	if (!complete) {
		return { complete: false, expectedKcal: null, ok: true, message: null };
	}

	const expected = protein_g * 4 + carbs_g * 4 + fat_g * 9;
	const diff = Math.abs(kcal - expected);
	const tolerance = Math.max(5, expected * 0.12);

	if (diff <= tolerance) {
		return { complete: true, expectedKcal: expected, ok: true, message: null };
	}

	return {
		complete: true,
		expectedKcal: expected,
		ok: false,
		message: `Entered ${kcal.toFixed(1)} kcal, but P×4 + C×4 + F×9 ≈ ${expected.toFixed(1)} kcal (off by ${diff.toFixed(1)})`,
	};
}
