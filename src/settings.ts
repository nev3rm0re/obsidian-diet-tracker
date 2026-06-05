import { App, PluginSettingTab, Setting } from "obsidian";
import type DietTrackerPlugin from "../main";
import type { DailySpineConfig } from "@diet-tracker/core";
import { DEFAULT_DAILY_SPINE } from "@diet-tracker/core";

export type { DailySpineConfig, SpineItem, SpineContent, SpineTimeRule } from "@diet-tracker/core";
export type { MacroTarget, MacroTargets } from "@diet-tracker/core";
export { NO_MACRO_TARGETS } from "@diet-tracker/core";
export { DEFAULT_DAILY_SPINE };

import { renderMcpSetupSection } from "./settings-mcp-setup";

export interface DefaultMealTime {
	name: string;
	suggestedTime: string;
}

export interface DietTrackerSettings {
	weightsFilePath: string;
	ingredientsFilePath: string;
	ingredientServingsFilePath: string;
	inventoryLotsFilePath: string;
	shoppingListFilePath: string;
	restockLogFilePath: string;
	mealsBasePath: string;
	mealTemplatesPath: string;
	dayPlanPresetsFilePath: string;
	targetsFilePath: string;
	defaultMealTimes: DefaultMealTime[];
	dailySpine: DailySpineConfig;
	/** HH:MM local time when the diet day advances (e.g. 04:00). Before then, Plan opens on previous day. 00:00 = off. */
	dayRolloverTime: string;
	/** Weekday (0=Sun … 6=Sat) for the inventory review prompt; -1 disables it. */
	inventoryReviewWeekday: number;
	/** Folder for weekly log/review notes (relative to vault root). */
	weekReviewsFolder: string;
	/** Basename format for week reviews. Tokens: {YYYY} ISO week-year, {WW} week 01–53, {W} week number. Include extension (e.g. .md). */
	weekReviewFilenameFormat: string;
}

export const DEFAULT_SETTINGS: DietTrackerSettings = {
	weightsFilePath: "Persona/Diet/weights.csv",
	ingredientsFilePath: "Persona/Diet/ingredients.csv",
	ingredientServingsFilePath: "Persona/Diet/ingredient-servings.csv",
	inventoryLotsFilePath: "Persona/Diet/inventory-lots.csv",
	shoppingListFilePath: "Persona/Diet/shopping-list.csv",
	restockLogFilePath: "Persona/Diet/restock-log.csv",
	mealsBasePath: "Persona/Diet/days",
	mealTemplatesPath: "Persona/Diet/meal-templates.json",
	dayPlanPresetsFilePath: "Persona/Diet/day-plan-presets.json",
	targetsFilePath: "Persona/Diet/targets.csv",
	defaultMealTimes: [
		{ name: "Morning shake", suggestedTime: "~08:00" },
		{ name: "Breakfast", suggestedTime: "~10:00" },
		{ name: "Lunch", suggestedTime: "~13:30" },
		{ name: "Snack", suggestedTime: "~16:00" },
		{ name: "Dinner", suggestedTime: "~19:00" },
	],
	dailySpine: DEFAULT_DAILY_SPINE,
	dayRolloverTime: "04:00",
	inventoryReviewWeekday: 5,
	weekReviewsFolder: "Logs/Reviews",
	weekReviewFilenameFormat: "week-{YYYY}-W{WW}.md",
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
			.setName("Inventory review day")
			.setDesc("Weekday to surface the inventory review prompt (reconcile actual vs tracked counts).")
			.addDropdown((dropdown) => {
				const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
				dropdown.addOption("-1", "Off");
				days.forEach((day, index) => dropdown.addOption(String(index), day));
				dropdown.setValue(String(this.plugin.settings.inventoryReviewWeekday));
				dropdown.onChange(async (value) => {
					this.plugin.settings.inventoryReviewWeekday = parseInt(value, 10);
					await this.plugin.saveSettings();
				});
			});

		new Setting(containerEl)
			.setName("Shopping list file path")
			.setDesc("Path to the CSV file storing items to buy")
			.addText((text) =>
				text
					.setPlaceholder("Persona/Diet/shopping-list.csv")
					.setValue(this.plugin.settings.shoppingListFilePath)
					.onChange(async (value) => {
						this.plugin.settings.shoppingListFilePath = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Restock log file path")
			.setDesc("Path to the CSV file storing purchased items added to inventory")
			.addText((text) =>
				text
					.setPlaceholder("Persona/Diet/restock-log.csv")
					.setValue(this.plugin.settings.restockLogFilePath)
					.onChange(async (value) => {
						this.plugin.settings.restockLogFilePath = value;
						await this.plugin.saveSettings();
					})
			);

		containerEl.createEl("h3", { text: "Dashboard" });

		new Setting(containerEl)
			.setName("Week reviews folder")
			.setDesc("Directory for weekly log/review notes opened from the dashboard calendar (relative to vault root)")
			.addText((text) =>
				text
					.setPlaceholder("Logs/Reviews")
					.setValue(this.plugin.settings.weekReviewsFolder)
					.onChange(async (value) => {
						this.plugin.settings.weekReviewsFolder = value.trim() || DEFAULT_SETTINGS.weekReviewsFolder;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Week review filename format")
			.setDesc(
				"Basename for each week note. Tokens: {YYYY} ISO week-year, {WW} week 01–53, {W} week without padding. Example: week-{YYYY}-W{WW}.md → week-2026-W21.md"
			)
			.addText((text) =>
				text
					.setPlaceholder("week-{YYYY}-W{WW}.md")
					.setValue(this.plugin.settings.weekReviewFilenameFormat)
					.onChange(async (value) => {
						this.plugin.settings.weekReviewFilenameFormat =
							value.trim() || DEFAULT_SETTINGS.weekReviewFilenameFormat;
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
			.setName("Diet day ends at")
			.setDesc(
				"Local time when a new diet day starts. Between midnight and this time (e.g. a 1:00 snack), Plan defaults to the previous calendar day. Use 00:00 to disable."
			)
			.addText((text) =>
				text
					.setPlaceholder("04:00")
					.setValue(this.plugin.settings.dayRolloverTime ?? "04:00")
					.onChange(async (value) => {
						this.plugin.settings.dayRolloverTime = value.trim() || "04:00";
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Default meal times")
			.setDesc("Preset names when adding a meal time (comma-separated). Example: Morning shake,Breakfast,Lunch,Dinner")
			.addText((text) =>
				text
					.setPlaceholder("Morning shake,Breakfast,Lunch,Dinner")
					.setValue(this.plugin.settings.defaultMealTimes.map(s => s.name).join(","))
					.onChange(async (value) => {
						const names = value.split(",").map(s => s.trim()).filter(s => s);
						this.plugin.settings.defaultMealTimes = names.map((name, i) => ({
							name,
							suggestedTime: DEFAULT_SETTINGS.defaultMealTimes[i]?.suggestedTime || ""
						}));
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Spine breakfast template")
			.setDesc("Template name inserted for the Breakfast meal time in the daily spine (case-insensitive match)")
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

		containerEl.createEl("h3", { text: "AI / MCP Setup" });
		renderMcpSetupSection(containerEl, this.plugin);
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
