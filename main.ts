import { Plugin, WorkspaceLeaf } from "obsidian";
import { DashboardView } from "./src/views/DashboardView";
import { IngredientsView } from "./src/views/IngredientsView";
import { InventoryView } from "./src/views/InventoryView";
import { MealPlannerView } from "./src/views/MealPlannerView";
import { MealTemplatesView } from "./src/views/MealTemplatesView";
import { TargetPhasesView } from "./src/views/TargetPhasesView";
import {
	VIEW_TYPE_DASHBOARD,
	VIEW_TYPE_INGREDIENTS,
	VIEW_TYPE_INVENTORY,
	VIEW_TYPE_MEAL_PLANNER,
	VIEW_TYPE_MEAL_TEMPLATES,
	VIEW_TYPE_TARGET_PHASES
} from "./src/diet-tracker-nav";
import { DietTrackerSettings, DietTrackerSettingTab, DEFAULT_SETTINGS } from "./src/settings";

export default class DietTrackerPlugin extends Plugin {
	settings: DietTrackerSettings;
	/** Set from Ingredients view; consumed when Inventory view opens. */
	private pendingInventoryAdd: string | null = null;

	setPendingInventoryAdd(ingredientId: string) {
		this.pendingInventoryAdd = ingredientId;
	}

	takePendingInventoryAdd(): string | null {
		const id = this.pendingInventoryAdd;
		this.pendingInventoryAdd = null;
		return id;
	}

	async onload() {
		await this.loadSettings();

		this.registerView(
			VIEW_TYPE_DASHBOARD,
			(leaf) => new DashboardView(leaf, this)
		);

		this.registerView(
			VIEW_TYPE_INGREDIENTS,
			(leaf) => new IngredientsView(leaf, this)
		);

		this.registerView(
			VIEW_TYPE_INVENTORY,
			(leaf) => new InventoryView(leaf, this)
		);

		this.registerView(
			VIEW_TYPE_MEAL_PLANNER,
			(leaf) => new MealPlannerView(leaf, this)
		);

		this.registerView(
			VIEW_TYPE_MEAL_TEMPLATES,
			(leaf) => new MealTemplatesView(leaf, this)
		);

		this.registerView(
			VIEW_TYPE_TARGET_PHASES,
			(leaf) => new TargetPhasesView(leaf, this)
		);

		this.addSettingTab(new DietTrackerSettingTab(this.app, this));

		this.addRibbonIcon("apple", "Open Weight Tracker", () => {
			this.activateDashboard();
		});

		this.addCommand({
			id: "open-diet-tracker-dashboard",
			name: "Open Weight Tracker",
			callback: () => {
				this.activateDashboard();
			},
		});

		this.addCommand({
			id: "open-ingredients-database",
			name: "Open Ingredients Database",
			callback: () => {
				this.activateIngredients();
			},
		});

		this.addCommand({
			id: "open-food-inventory",
			name: "Open Food Inventory",
			callback: () => {
				this.activateInventory();
			},
		});

		this.addCommand({
			id: "open-meal-planner",
			name: "Open Meal Planner",
			callback: () => {
				this.activateMealPlanner();
			},
		});

		this.addCommand({
			id: "open-meal-templates",
			name: "Open Template Browser",
			callback: () => {
				this.activateMealTemplates();
			},
		});

		this.addCommand({
			id: "open-target-phases",
			name: "Open Target Phases",
			callback: () => {
				this.activateTargetPhases();
			},
		});
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	/** Switch the given leaf (or active leaf) to another diet tracker view */
	async navigateToView(viewType: string, leaf?: WorkspaceLeaf) {
		const targetLeaf = leaf ?? this.app.workspace.getMostRecentLeaf();
		if (!targetLeaf) return;
		await targetLeaf.setViewState({ type: viewType, active: true });
	}

	private async activateView(viewType: string) {
		const { workspace } = this.app;

		let leaf: WorkspaceLeaf | null = null;
		const leaves = workspace.getLeavesOfType(viewType);

		if (leaves.length > 0) {
			leaf = leaves[0];
		} else {
			leaf = workspace.getLeaf("tab");
			if (leaf) {
				await leaf.setViewState({ type: viewType, active: true });
			}
		}

		if (leaf) {
			workspace.revealLeaf(leaf);
		}
	}

	async activateDashboard() {
		return this.activateView(VIEW_TYPE_DASHBOARD);
	}

	async activateIngredients() {
		return this.activateView(VIEW_TYPE_INGREDIENTS);
	}

	async activateInventory() {
		return this.activateView(VIEW_TYPE_INVENTORY);
	}

	async activateMealPlanner() {
		return this.activateView(VIEW_TYPE_MEAL_PLANNER);
	}

	async activateMealTemplates() {
		return this.activateView(VIEW_TYPE_MEAL_TEMPLATES);
	}

	async activateTargetPhases() {
		return this.activateView(VIEW_TYPE_TARGET_PHASES);
	}

	onunload() {}
}
