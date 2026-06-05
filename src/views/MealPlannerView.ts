import { ItemView, WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { VIEW_TYPE_MEAL_PLANNER } from "../diet-tracker-nav";
import { mountDietTrackerViewShell } from "../ui/diet-view-layout";
import { MealPlanner } from "../widgets/MealPlanner";

export { VIEW_TYPE_MEAL_PLANNER };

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
		const { contentEl } = mountDietTrackerViewShell(
			this.contentEl,
			this.plugin,
			VIEW_TYPE_MEAL_PLANNER,
			this.leaf,
			{ viewClass: "diet-tracker-meal-planner-view" }
		);

		this.mealPlannerWidget = new MealPlanner(contentEl, this.plugin);
		await this.mealPlannerWidget.render();
	}

	async openDay(dateStr: string) {
		await this.mealPlannerWidget?.setViewedDate(dateStr);
	}

	async refreshWeights() {
		await this.mealPlannerWidget?.refreshWeights();
	}

	async onClose() {
		if (this.mealPlannerWidget) {
			this.mealPlannerWidget.destroy();
		}
	}
}
