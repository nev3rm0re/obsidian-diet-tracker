import { ItemView, WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { MealTemplates } from "../widgets/MealTemplates";

export const VIEW_TYPE_MEAL_TEMPLATES = "diet-tracker-meal-templates";

export class MealTemplatesView extends ItemView {
	plugin: DietTrackerPlugin;
	private mealTemplatesWidget: MealTemplates | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: DietTrackerPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_MEAL_TEMPLATES;
	}

	getDisplayText(): string {
		return "Meal Templates";
	}

	getIcon(): string {
		return "layout-template";
	}

	async onOpen() {
		const container = this.containerEl.children[1];
		container.empty();
		container.addClass("diet-tracker-meal-templates-view");

		this.mealTemplatesWidget = new MealTemplates(container as HTMLElement, this.plugin);
		await this.mealTemplatesWidget.render();
	}

	async onClose() {
		if (this.mealTemplatesWidget) {
			this.mealTemplatesWidget.destroy();
		}
	}
}
