import { App, PluginSettingTab, Setting } from "obsidian";
import type DietTrackerPlugin from "../main";

export interface DefaultSlot {
	name: string;
	suggestedTime: string;
}

export interface MacroTarget {
	min: number;
	max: number | null;  // null means "no upper limit" (e.g., 410+ carbs)
}

export interface MacroTargets {
	kcal: MacroTarget;
	protein: MacroTarget;
	fat: MacroTarget;
	carbs: MacroTarget;
	fiber: MacroTarget;
}

export interface DietTrackerSettings {
	weightsFilePath: string;
	ingredientsFilePath: string;
	inventoryFilePath: string;
	mealsBasePath: string;
	mealTemplatesPath: string;
	targetsFilePath: string;
	defaultSlots: DefaultSlot[];
	restDayTargets: MacroTargets;
	trainingDayTargets: MacroTargets;
}

export const DEFAULT_SETTINGS: DietTrackerSettings = {
	weightsFilePath: "Persona/Diet/weights.csv",
	ingredientsFilePath: "Persona/Diet/ingredients.csv",
	inventoryFilePath: "Persona/Diet/inventory.csv",
	mealsBasePath: "Persona/Diet/days",
	mealTemplatesPath: "Persona/Diet/meal-templates.json",
	targetsFilePath: "Persona/Diet/targets.csv",
	defaultSlots: [
		{ name: "Morning shake", suggestedTime: "~08:00" },
		{ name: "Breakfast", suggestedTime: "~10:00" },
		{ name: "Lunch", suggestedTime: "~13:30" },
		{ name: "Snack", suggestedTime: "~16:00" },
		{ name: "Dinner", suggestedTime: "~19:00" },
	],
	restDayTargets: {
		kcal: { min: 3300, max: 3300 },
		protein: { min: 180, max: 220 },
		fat: { min: 75, max: 95 },
		carbs: { min: 410, max: null },
		fiber: { min: 35, max: 45 },
	},
	trainingDayTargets: {
		kcal: { min: 3800, max: 3800 },
		protein: { min: 180, max: 220 },
		fat: { min: 75, max: 95 },
		carbs: { min: 540, max: null },
		fiber: { min: 35, max: 45 },
	},
};

export class DietTrackerSettingTab extends PluginSettingTab {
	plugin: DietTrackerPlugin;

	constructor(app: App, plugin: DietTrackerPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl("h2", { text: "Diet Tracker Settings" });

		new Setting(containerEl)
			.setName("Weights file path")
			.setDesc("Path to the CSV file storing weight data (relative to vault root)")
			.addText((text) =>
				text
					.setPlaceholder("Persona/Diet/weights.csv")
					.setValue(this.plugin.settings.weightsFilePath)
					.onChange(async (value) => {
						this.plugin.settings.weightsFilePath = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Ingredients file path")
			.setDesc("Path to the CSV file storing ingredients database (relative to vault root)")
			.addText((text) =>
				text
					.setPlaceholder("Persona/Diet/ingredients.csv")
					.setValue(this.plugin.settings.ingredientsFilePath)
					.onChange(async (value) => {
						this.plugin.settings.ingredientsFilePath = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Inventory file path")
			.setDesc("Path to the CSV file storing food inventory (relative to vault root)")
			.addText((text) =>
				text
					.setPlaceholder("Persona/Diet/inventory.csv")
					.setValue(this.plugin.settings.inventoryFilePath)
					.onChange(async (value) => {
						this.plugin.settings.inventoryFilePath = value;
						await this.plugin.saveSettings();
					})
			);

		containerEl.createEl("h3", { text: "Meal Planner" });

		new Setting(containerEl)
			.setName("Daily meal plans directory")
			.setDesc("Directory for storing daily meal plan JSON files (relative to vault root)")
			.addText((text) =>
				text
					.setPlaceholder("Persona/Diet/days")
					.setValue(this.plugin.settings.mealsBasePath)
					.onChange(async (value) => {
						this.plugin.settings.mealsBasePath = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Meal templates file")
			.setDesc("Path to the JSON file storing reusable meal templates")
			.addText((text) =>
				text
					.setPlaceholder("Persona/Diet/meal-templates.json")
					.setValue(this.plugin.settings.mealTemplatesPath)
					.onChange(async (value) => {
						this.plugin.settings.mealTemplatesPath = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Default meal slots")
			.setDesc("Configure default meal slot names (comma-separated). Example: Morning shake,Breakfast,Lunch,Dinner")
			.addText((text) =>
				text
					.setPlaceholder("Morning shake,Breakfast,Lunch,Dinner")
					.setValue(this.plugin.settings.defaultSlots.map(s => s.name).join(","))
					.onChange(async (value) => {
						const names = value.split(",").map(s => s.trim()).filter(s => s);
						this.plugin.settings.defaultSlots = names.map((name, i) => ({
							name,
							suggestedTime: DEFAULT_SETTINGS.defaultSlots[i]?.suggestedTime || ""
						}));
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Target phases file")
			.setDesc("Path to the CSV file storing macro target phases/history")
			.addText((text) =>
				text
					.setPlaceholder("Persona/Diet/targets.csv")
					.setValue(this.plugin.settings.targetsFilePath)
					.onChange(async (value) => {
						this.plugin.settings.targetsFilePath = value;
						await this.plugin.saveSettings();
					})
			);

		containerEl.createEl("h3", { text: "Fallback Macro Targets" });
		containerEl.createEl("p", { 
			text: "These targets are used when no matching phase is found in the targets file. Manage target phases via the Target Phases view.",
			cls: "setting-item-description"
		});

		this.renderTargetsSection(containerEl, "Rest Day (Fallback)", "restDayTargets");
		this.renderTargetsSection(containerEl, "Training Day (Fallback)", "trainingDayTargets");
	}

	private renderTargetsSection(
		containerEl: HTMLElement, 
		title: string, 
		key: "restDayTargets" | "trainingDayTargets"
	) {
		const section = containerEl.createEl("div", { cls: "targets-section" });
		section.createEl("h4", { text: title });

		const targets = this.plugin.settings[key];

		const macros: Array<{ name: string; field: keyof MacroTargets; unit: string }> = [
			{ name: "Calories", field: "kcal", unit: "kcal" },
			{ name: "Protein", field: "protein", unit: "g" },
			{ name: "Fat", field: "fat", unit: "g" },
			{ name: "Carbs", field: "carbs", unit: "g" },
			{ name: "Fiber", field: "fiber", unit: "g" },
		];

		for (const macro of macros) {
			const target = targets[macro.field];
			new Setting(section)
				.setName(macro.name)
				.setDesc(`${macro.unit} (min-max, leave max empty for no upper limit)`)
				.addText((text) =>
					text
						.setPlaceholder("min")
						.setValue(String(target.min))
						.onChange(async (value) => {
							this.plugin.settings[key][macro.field].min = Number(value) || 0;
							await this.plugin.saveSettings();
						})
				)
				.addText((text) =>
					text
						.setPlaceholder("max (optional)")
						.setValue(target.max !== null ? String(target.max) : "")
						.onChange(async (value) => {
							this.plugin.settings[key][macro.field].max = value ? Number(value) : null;
							await this.plugin.saveSettings();
						})
				);
		}
	}
}
