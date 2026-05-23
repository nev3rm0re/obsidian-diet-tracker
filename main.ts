import { Plugin, WorkspaceLeaf } from "obsidian";
import { DashboardView, VIEW_TYPE_DASHBOARD } from "./src/views/DashboardView";
import { IngredientsView, VIEW_TYPE_INGREDIENTS } from "./src/views/IngredientsView";
import { InventoryView, VIEW_TYPE_INVENTORY } from "./src/views/InventoryView";
import { MealPlannerView, VIEW_TYPE_MEAL_PLANNER } from "./src/views/MealPlannerView";
import { MealTemplatesView, VIEW_TYPE_MEAL_TEMPLATES } from "./src/views/MealTemplatesView";
import { TargetPhasesView, VIEW_TYPE_TARGET_PHASES } from "./src/views/TargetPhasesView";
import { DietTrackerSettings, DietTrackerSettingTab, DEFAULT_SETTINGS } from "./src/settings";

export default class DietTrackerPlugin extends Plugin {
	settings: DietTrackerSettings;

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

		this.addRibbonIcon("apple", "Diet Tracker Dashboard", () => {
			this.activateDashboard();
		});

		this.addCommand({
			id: "open-diet-tracker-dashboard",
			name: "Open Dashboard",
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
			name: "Open Meal Templates",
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

	async activateDashboard() {
		const { workspace } = this.app;

		let leaf: WorkspaceLeaf | null = null;
		const leaves = workspace.getLeavesOfType(VIEW_TYPE_DASHBOARD);

		if (leaves.length > 0) {
			leaf = leaves[0];
		} else {
			leaf = workspace.getLeaf("tab");
			if (leaf) {
				await leaf.setViewState({
					type: VIEW_TYPE_DASHBOARD,
					active: true,
				});
			}
		}

		if (leaf) {
			workspace.revealLeaf(leaf);
		}
	}

	async activateIngredients() {
		const { workspace } = this.app;

		let leaf: WorkspaceLeaf | null = null;
		const leaves = workspace.getLeavesOfType(VIEW_TYPE_INGREDIENTS);

		if (leaves.length > 0) {
			leaf = leaves[0];
		} else {
			leaf = workspace.getLeaf("tab");
			if (leaf) {
				await leaf.setViewState({
					type: VIEW_TYPE_INGREDIENTS,
					active: true,
				});
			}
		}

		if (leaf) {
			workspace.revealLeaf(leaf);
		}
	}

	async activateInventory() {
		const { workspace } = this.app;

		let leaf: WorkspaceLeaf | null = null;
		const leaves = workspace.getLeavesOfType(VIEW_TYPE_INVENTORY);

		if (leaves.length > 0) {
			leaf = leaves[0];
		} else {
			leaf = workspace.getLeaf("tab");
			if (leaf) {
				await leaf.setViewState({
					type: VIEW_TYPE_INVENTORY,
					active: true,
				});
			}
		}

		if (leaf) {
			workspace.revealLeaf(leaf);
		}
	}

	async activateMealPlanner() {
		const { workspace } = this.app;

		let leaf: WorkspaceLeaf | null = null;
		const leaves = workspace.getLeavesOfType(VIEW_TYPE_MEAL_PLANNER);

		if (leaves.length > 0) {
			leaf = leaves[0];
		} else {
			leaf = workspace.getLeaf("tab");
			if (leaf) {
				await leaf.setViewState({
					type: VIEW_TYPE_MEAL_PLANNER,
					active: true,
				});
			}
		}

		if (leaf) {
			workspace.revealLeaf(leaf);
		}
	}

	async activateMealTemplates() {
		const { workspace } = this.app;

		let leaf: WorkspaceLeaf | null = null;
		const leaves = workspace.getLeavesOfType(VIEW_TYPE_MEAL_TEMPLATES);

		if (leaves.length > 0) {
			leaf = leaves[0];
		} else {
			leaf = workspace.getLeaf("tab");
			if (leaf) {
				await leaf.setViewState({
					type: VIEW_TYPE_MEAL_TEMPLATES,
					active: true,
				});
			}
		}

		if (leaf) {
			workspace.revealLeaf(leaf);
		}
	}

	async activateTargetPhases() {
		const { workspace } = this.app;

		let leaf: WorkspaceLeaf | null = null;
		const leaves = workspace.getLeavesOfType(VIEW_TYPE_TARGET_PHASES);

		if (leaves.length > 0) {
			leaf = leaves[0];
		} else {
			leaf = workspace.getLeaf("tab");
			if (leaf) {
				await leaf.setViewState({
					type: VIEW_TYPE_TARGET_PHASES,
					active: true,
				});
			}
		}

		if (leaf) {
			workspace.revealLeaf(leaf);
		}
	}

	onunload() {}
}
