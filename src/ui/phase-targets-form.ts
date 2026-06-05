import type { MacroTarget, MacroTargets } from "../settings";
import { formatKcalBandFromPFC, kcalBandFromPFC } from "@diet-tracker/core";

type MacroKey = keyof MacroTargets;

interface MacroFieldConfig {
	key: MacroKey;
	label: string;
	unit: string;
	defaultSliderMax: number;
	step: number;
}

const PFCF_FIELDS: MacroFieldConfig[] = [
	{ key: "protein", label: "Protein", unit: "g", defaultSliderMax: 300, step: 5 },
	{ key: "fat", label: "Fat", unit: "g", defaultSliderMax: 200, step: 5 },
	{ key: "carbs", label: "Carbs", unit: "g", defaultSliderMax: 600, step: 10 },
	{ key: "fiber", label: "Fiber", unit: "g", defaultSliderMax: 80, step: 1 },
];

const KCAL_FIELD: MacroFieldConfig = {
	key: "kcal",
	label: "Calories",
	unit: "kcal",
	defaultSliderMax: 5000,
	step: 50,
};

function readTargetBand(minInput: HTMLInputElement, maxInput: HTMLInputElement): MacroTarget {
	const min = parseFloat(minInput.value);
	const maxRaw = maxInput.value.trim();
	return {
		min: Number.isFinite(min) ? min : 0,
		max: maxRaw === "" ? null : (Number.isFinite(parseFloat(maxRaw)) ? parseFloat(maxRaw) : null),
	};
}

function ensureSliderMax(slider: HTMLInputElement, sliderMax: { value: number }, value: number) {
	if (value > sliderMax.value) {
		sliderMax.value = Math.ceil(value * 1.1);
		slider.max = String(sliderMax.value);
	}
}

function mountSyncedRangeControl(
	row: HTMLElement,
	which: "min" | "max",
	config: MacroFieldConfig,
	initial: number | null,
	onChange: () => void
): { input: HTMLInputElement; setEnabled: (on: boolean) => void } {
	const wrap = row.createEl("div", { cls: `target-range-${which}` });
	const input = wrap.createEl("input", {
		type: "number",
		cls: "target-input",
		attr: { step: String(config.step), "aria-label": `${config.label} ${which}` },
	}) as HTMLInputElement;
	if (initial !== null) input.value = String(initial);
	if (which === "max") input.placeholder = "max (optional)";

	const sliderMax = { value: config.defaultSliderMax };
	const slider = wrap.createEl("input", {
		type: "range",
		cls: "target-range-slider",
		attr: {
			min: "0",
			max: String(sliderMax.value),
			step: String(config.step),
			"aria-label": `${config.label} ${which} slider`,
		},
	}) as HTMLInputElement;

	const syncFromInput = () => {
		const n = parseFloat(input.value);
		if (!Number.isFinite(n)) {
			if (which === "max") {
				slider.disabled = true;
			}
			onChange();
			return;
		}
		ensureSliderMax(slider, sliderMax, n);
		slider.value = String(Math.min(n, sliderMax.value));
		if (which === "max") slider.disabled = false;
		onChange();
	};

	input.addEventListener("input", syncFromInput);
	slider.addEventListener("input", () => {
		input.value = slider.value;
		onChange();
	});

	if (which === "max" && initial === null) {
		slider.disabled = true;
	}

	return {
		input,
		setEnabled(on: boolean) {
			slider.disabled = !on;
		},
	};
}

function mountMacroRow(
	form: HTMLElement,
	config: MacroFieldConfig,
	defaults: MacroTargets,
	bands: Partial<Record<MacroKey, { min: HTMLInputElement; max: HTMLInputElement }>>,
	onChange: () => void
) {
	const target = defaults[config.key];
	const row = form.createEl("div", { cls: "target-macro-row" });
	row.createEl("label", { text: config.label });

	const controls = row.createEl("div", { cls: "target-macro-controls" });
	const minCtl = mountSyncedRangeControl(controls, "min", config, target.min, onChange);
	controls.createEl("span", { cls: "target-range-sep", text: "–" });
	const maxCtl = mountSyncedRangeControl(controls, "max", config, target.max, onChange);

	maxCtl.input.addEventListener("input", () => {
		const hasMax = maxCtl.input.value.trim() !== "";
		maxCtl.setEnabled(hasMax);
	});

	if (config.unit) {
		controls.createEl("span", { cls: "target-macro-unit", text: config.unit });
	}

	bands[config.key] = { min: minCtl.input, max: maxCtl.input };
}

export function mountPhaseTargetsForm(
	container: HTMLElement,
	defaults: MacroTargets
): { getTargets: () => MacroTargets } {
	const form = container.createEl("div", { cls: "targets-form" });
	const bands: Partial<Record<MacroKey, { min: HTMLInputElement; max: HTMLInputElement }>> = {};

	const updateDerivedKcal = () => {
		const protein = readTargetBand(bands.protein!.min, bands.protein!.max);
		const fat = readTargetBand(bands.fat!.min, bands.fat!.max);
		const carbs = readTargetBand(bands.carbs!.min, bands.carbs!.max);
		const { minKcal, maxKcal } = kcalBandFromPFC(protein, fat, carbs);
		derivedEl.setText(`From P/C/F (4/4/9): ${formatKcalBandFromPFC(minKcal, maxKcal)}`);
	};

	for (const config of PFCF_FIELDS) {
		mountMacroRow(form, config, defaults, bands, updateDerivedKcal);
	}

	const derivedEl = form.createEl("div", { cls: "phase-derived-kcal" });
	updateDerivedKcal();
	mountMacroRow(form, KCAL_FIELD, defaults, bands, () => {});

	return {
		getTargets: () => ({
			protein: readTargetBand(bands.protein!.min, bands.protein!.max),
			fat: readTargetBand(bands.fat!.min, bands.fat!.max),
			carbs: readTargetBand(bands.carbs!.min, bands.carbs!.max),
			fiber: readTargetBand(bands.fiber!.min, bands.fiber!.max),
			kcal: readTargetBand(bands.kcal!.min, bands.kcal!.max),
		}),
	};
}
