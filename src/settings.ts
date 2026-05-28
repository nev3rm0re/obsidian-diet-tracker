import { App, PluginSettingTab, Setting } from "obsidian";
import type DietTrackerPlugin from "../main";
import type { DailySpineConfig } from "./utils/daily-spine";

export type { DailySpineConfig, SpineItem, SpineContent, SpineTimeRule } from "./utils/daily-spine";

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

/** Used when no target phase matches the date (no settings fallback). */
export const NO_MACRO_TARGETS: MacroTargets = {
	kcal: { min: 0, max: null },
	protein: { min: 0, max: null },
	fat: { min: 0, max: null },
	carbs: { min: 0, max: null },
	fiber: { min: 0, max: null },
};

export interface DietTrackerSettings {
	weightsFilePath: string;
	ingredientsFilePath: string;
	ingredientServingsFilePath: string;
	inventoryFilePath: string;
	inventoryLotsFilePath: string;
	mealsBasePath: string;
	mealTemplatesPath: string;
	targetsFilePath: string;
	defaultSlots: DefaultSlot[];
	dailySpine: DailySpineConfig;
}

export const DEFAULT_DAILY_SPINE: DailySpineConfig = {
	items: [
		{
			slotName: "Morning shake",
			time: { type: "offset_minutes", minutes: 30 },
			content: {
				type: "meal",
				name: "Whey shake",
				parts: [
					{ ingredient: "whey", quantity: 1, unit: "scoop" },
					{ ingredient: "semidesnatada_milk_hacendado", quantity: 200, unit: "ml" }
				]
			}
		},
		{
			slotName: "Breakfast",
			time: { type: "hours_after_previous", hours: 3 },
			content: { type: "template", name: "breakfast" }
		},
		{
			slotName: "Evening shake",
			time: { type: "fixed", time: "22:00" },
			content: {
				type: "meal",
				name: "Casein shake",
				parts: [
					{ ingredient: "casein", quantity: 1, unit: "scoop" },
					{ ingredient: "semidesnatada_milk_hacendado", quantity: 200, unit: "ml" }
				]
			}
		}
	]
};

export const DEFAULT_SETTINGS: DietTrackerSettings = {
	weightsFilePath: "Persona/Diet/weights.csv",
	ingredientsFilePath: "Persona/Diet/ingredients.csv",
	ingredientServingsFilePath: "Persona/Diet/ingredient-servings.csv",
	inventoryFilePath: "Persona/Diet/inventory.csv",
	inventoryLotsFilePath: "Persona/Diet/inventory-lots.csv",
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
	dailySpine: DEFAULT_DAILY_SPINE,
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
			.setName("Ingredient servings file path")
			.setDesc("Per-ingredient log units (pouch, can, glass). Global g/ml are shared — not stored here.")
			.addText((text) =>
				text
					.setPlaceholder("Persona/Diet/ingredient-servings.csv")
					.setValue(this.plugin.settings.ingredientServingsFilePath)
					.onChange(async (value) => {
						this.plugin.settings.ingredientServingsFilePath = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Inventory lots file path")
			.setDesc("Path to the CSV file storing inventory lots (linked to ingredients)")
			.addText((text) =>
				text
					.setPlaceholder("Persona/Diet/inventory-lots.csv")
					.setValue(this.plugin.settings.inventoryLotsFilePath)
					.onChange(async (value) => {
						this.plugin.settings.inventoryLotsFilePath = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Legacy inventory file path")
			.setDesc("Old flat inventory CSV (used for migration only)")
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
			.setName("Spine breakfast template")
			.setDesc("Template name inserted for the Breakfast spine slot (case-insensitive match)")
			.addText((text) =>
				text
					.setPlaceholder("breakfast")
					.setValue(this.getSpineBreakfastTemplateName())
					.onChange(async (value) => {
						this.setSpineBreakfastTemplateName(value.trim() || "breakfast");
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
	}

	private getSpineBreakfastTemplateName(): string {
		const breakfast = this.plugin.settings.dailySpine?.items.find(
			item => item.slotName.toLowerCase() === "breakfast"
		);
		if (breakfast?.content.type === "template") {
			return breakfast.content.name;
		}
		return "breakfast";
	}

	private setSpineBreakfastTemplateName(name: string) {
		if (!this.plugin.settings.dailySpine?.items.length) {
			this.plugin.settings.dailySpine = DEFAULT_DAILY_SPINE;
		}
		const breakfast = this.plugin.settings.dailySpine.items.find(
			item => item.slotName.toLowerCase() === "breakfast"
		);
		if (breakfast) {
			breakfast.content = { type: "template", name };
		}
	}
}
