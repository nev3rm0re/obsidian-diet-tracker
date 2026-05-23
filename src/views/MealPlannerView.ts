import { ItemView, WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { MealPlanner } from "../widgets/MealPlanner";

export const VIEW_TYPE_MEAL_PLANNER = "diet-tracker-meal-planner";

export class MealPlannerView extends ItemView {
	plugin: DietTrackerPlugin;
	private mealPlannerWidget: MealPlanner | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: DietTrackerPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_MEAL_PLANNER;
	}

	getDisplayText(): string {
		return "Meal Planner";
	}

	getIcon(): string {
		return "utensils";
	}

	async onOpen() {
		const container = this.containerEl.children[1];
		container.empty();
		container.addClass("diet-tracker-meal-planner-view");

		this.mealPlannerWidget = new MealPlanner(container as HTMLElement, this.plugin);
		await this.mealPlannerWidget.render();
	}

	async onClose() {
		if (this.mealPlannerWidget) {
			this.mealPlannerWidget.destroy();
		}
	}
}
