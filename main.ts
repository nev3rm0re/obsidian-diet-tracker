import { Plugin, WorkspaceLeaf, Notice, Platform } from "obsidian";
import { DashboardView } from "./src/views/DashboardView";
import { WeightView } from "./src/views/WeightView";
import { MealPlannerView } from "./src/views/MealPlannerView";
import { IngredientsView } from "./src/views/IngredientsView";
import { InventoryView } from "./src/views/InventoryView";
import { ShoppingView } from "./src/views/ShoppingView";
import { MealTemplatesView } from "./src/views/MealTemplatesView";
import { TargetPhasesView } from "./src/views/TargetPhasesView";
import { WeightSidebarView } from "./src/views/WeightSidebarView";
import {
	VIEW_TYPE_DASHBOARD,
	VIEW_TYPE_WEIGHT,
	VIEW_TYPE_WEIGHT_SIDEBAR,
	VIEW_TYPE_INGREDIENTS,
	VIEW_TYPE_INVENTORY,
	VIEW_TYPE_SHOPPING,
	VIEW_TYPE_MEAL_PLANNER,
	VIEW_TYPE_MEAL_TEMPLATES,
	VIEW_TYPE_TARGET_PHASES
} from "./src/diet-tracker-nav";
import { DietTrackerSettings, DietTrackerSettingTab, DEFAULT_SETTINGS, type DefaultMealTime } from "./src/settings";
import { buildWeekReviewFilePath } from "@diet-tracker/core";
import { openOrCreateVaultFile } from "./src/utils/vault-files";
import {
	copyClaudeDesktopMcpConfig,
	installClaudeCodeMcpConfigInVault,
} from "./src/settings-mcp-setup";
import { parseIngredientsCSV } from "@diet-tracker/core";
import { parseIngredientServingsCSV } from "@diet-tracker/core";
import { migrateLegacyServings, getDefaultPartUnit } from "@diet-tracker/core";
import { getIngredientDisplayName } from "@diet-tracker/core";
import { mergeShoppingListItem } from "@diet-tracker/core";
import {
	loadShoppingListFromVault,
	saveShoppingListToVault,
} from "./src/utils/shopping-vault";
import {
	getEffectiveDietDate,
	getDayRolloverMinutes,
	toLocalDateString,
} from "@diet-tracker/core";

export default class DietTrackerPlugin extends Plugin {
	settings: DietTrackerSettings;
	/** Set from period report / elsewhere; consumed when Ingredients view opens. */
	private pendingIngredientsSearch: string | null = null;

	setPendingIngredientsSearch(query: string) {
		this.pendingIngredientsSearch = query;
	}

	takePendingIngredientsSearch(): string | null {
		const query = this.pendingIngredientsSearch;
		this.pendingIngredientsSearch = null;
		return query;
	}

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
			VIEW_TYPE_WEIGHT,
			(leaf) => new WeightView(leaf, this)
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
			VIEW_TYPE_SHOPPING,
			(leaf) => new ShoppingView(leaf, this)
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

		this.registerView(
			VIEW_TYPE_WEIGHT_SIDEBAR,
			(leaf) => new WeightSidebarView(leaf, this)
		);

		this.addSettingTab(new DietTrackerSettingTab(this.app, this));

		this.addRibbonIcon("utensils", "Open Diet day", () => {
			void this.openCurrentDietDay();
		});

		this.addCommand({
			id: "open-diet-day",
			name: "Open Diet day",
			callback: () => {
				void this.openCurrentDietDay();
			},
		});

		this.addCommand({
			id: "open-diet-tracker-dashboard",
			name: "Open Diet Dashboard",
			callback: () => {
				this.activateDashboard();
			},
		});

		this.addCommand({
			id: "open-diet-tracker-weight",
			name: "Open Weight Tracker",
			callback: () => {
				this.activateWeight();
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
			id: "open-shopping-list",
			name: "Open Shopping List",
			callback: () => {
				this.activateShopping();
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

		this.addCommand({
			id: "copy-claude-desktop-mcp-config",
			name: "Copy MCP config for Claude Desktop",
			callback: () => {
				void copyClaudeDesktopMcpConfig(this);
			},
		});

		this.addCommand({
			id: "install-claude-code-mcp-config",
			name: "Install Claude Code MCP config in vault",
			callback: () => {
				void installClaudeCodeMcpConfigInVault(this);
			},
		});
	}

	async loadSettings() {
		const loaded = (await this.loadData()) as Partial<DietTrackerSettings> & { defaultSlots?: DefaultMealTime[] } | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, loaded ?? {});
		if (loaded?.defaultSlots && !loaded.defaultMealTimes) {
			this.settings.defaultMealTimes = loaded.defaultSlots;
		}
		if (!Array.isArray(this.settings.defaultMealTimes)) {
			this.settings.defaultMealTimes = DEFAULT_SETTINGS.defaultMealTimes;
		}
		delete (this.settings as unknown as Record<string, unknown>).defaultSlots;
		delete (this.settings as unknown as Record<string, unknown>).inventoryFilePath;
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

	async activateWeight() {
		return this.activateView(VIEW_TYPE_WEIGHT);
	}

	/** Open Today for the current effective diet day (respects day rollover). */
	async openCurrentDietDay() {
		const rollover = getDayRolloverMinutes(this.settings.dayRolloverTime);
		const dateStr = toLocalDateString(getEffectiveDietDate(new Date(), rollover));
		await this.openDayPlan(dateStr);
	}

	/** Open Today (meal planner) for a specific diet day (YYYY-MM-DD). Creates plan on first save. */
	async openDayPlan(dateStr: string) {
		await this.activateMealPlanner();
		await this.ensureWeightSidebar();
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_MEAL_PLANNER)) {
			if (leaf.view instanceof MealPlannerView) {
				await leaf.view.openDay(dateStr);
				return;
			}
		}
	}

	private async ensureWeightSidebar() {
		if (Platform.isMobile) return;

		const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_WEIGHT_SIDEBAR);
		if (existing.length > 0) {
			this.app.workspace.revealLeaf(existing[0]);
			return;
		}

		const rightLeaf = this.app.workspace.getRightLeaf(false);
		if (rightLeaf) {
			await rightLeaf.setViewState({ type: VIEW_TYPE_WEIGHT_SIDEBAR, active: true });
		}
	}

	async refreshWeightSidebar() {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_WEIGHT_SIDEBAR)) {
			if (leaf.view instanceof WeightSidebarView) {
				await leaf.view.refresh();
			}
		}
	}

	/** Open weekly review note for an ISO week; creates the file if it does not exist. */
	async openWeekReview(isoYear: number, isoWeek: number) {
		const path = buildWeekReviewFilePath(
			this.settings.weekReviewsFolder,
			this.settings.weekReviewFilenameFormat,
			isoYear,
			isoWeek
		);
		await openOrCreateVaultFile(this.app, path);
	}

	async activateIngredients() {
		return this.activateView(VIEW_TYPE_INGREDIENTS);
	}

	/** Open Ingredients view with search prefilled (id or display name fragment). */
	async openIngredientsFiltered(query: string) {
		this.setPendingIngredientsSearch(query);
		await this.activateIngredients();
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_INGREDIENTS)) {
			if (leaf.view instanceof IngredientsView) {
				leaf.view.applyPendingSearch();
				return;
			}
		}
	}

	async activateInventory() {
		return this.activateView(VIEW_TYPE_INVENTORY);
	}

	async activateShopping() {
		return this.activateView(VIEW_TYPE_SHOPPING);
	}

	/** Add or merge an ingredient on the shopping list (default qty 1, default serving unit). */
	async addToShoppingList(
		ingredientId: string,
		opts: { quantity?: number; unit?: string } = {}
	): Promise<void> {
		const quantity = opts.quantity ?? 1;

		let unit = opts.unit;
		if (!unit) {
			try {
				const ingPath = this.settings.ingredientsFilePath;
				const ingFile = this.app.vault.getAbstractFileByPath(ingPath);
				const ingredients = ingFile
					? parseIngredientsCSV(await this.app.vault.cachedRead(ingFile as any))
					: [];
				const ingredient = ingredients.find(i => i.ingredient === ingredientId);
				const servPath = this.settings.ingredientServingsFilePath;
				const servFile = this.app.vault.getAbstractFileByPath(servPath);
				const servRows = servFile
					? parseIngredientServingsCSV(await this.app.vault.cachedRead(servFile as any))
					: [];
				const servings = migrateLegacyServings(ingredients, servRows).rows;
				unit = ingredient ? getDefaultPartUnit(ingredient, servings) : "unit";
			} catch {
				unit = "unit";
			}
		}

		const path = this.settings.shoppingListFilePath;
		let items = await loadShoppingListFromVault(this.app, path);
		items = mergeShoppingListItem(items, ingredientId, quantity, unit);
		await saveShoppingListToVault(this.app, path, items);

		let displayName = ingredientId.replace(/_/g, " ");
		try {
			const ingFile = this.app.vault.getAbstractFileByPath(this.settings.ingredientsFilePath);
			if (ingFile) {
				const ingredients = parseIngredientsCSV(await this.app.vault.cachedRead(ingFile as any));
				const ing = ingredients.find(i => i.ingredient === ingredientId);
				if (ing) displayName = getIngredientDisplayName(ing);
			}
		} catch {
			// keep fallback name
		}

		new Notice(`Added ${displayName} to shopping list`);

		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SHOPPING)) {
			if (leaf.view instanceof ShoppingView) {
				await leaf.view.refresh();
				return;
			}
		}
	}

	async activateMealPlanner() {
		await this.activateView(VIEW_TYPE_MEAL_PLANNER);
		await this.ensureWeightSidebar();
	}

	async activateMealTemplates() {
		return this.activateView(VIEW_TYPE_MEAL_TEMPLATES);
	}

	async activateTargetPhases() {
		return this.activateView(VIEW_TYPE_TARGET_PHASES);
	}

	onunload() {}
}
