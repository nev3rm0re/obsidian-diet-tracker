import { ItemView, Platform, WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { VIEW_TYPE_MEAL_PLANNER, VIEW_TYPE_WEIGHT_SIDEBAR } from "../diet-tracker-nav";
import { MealPlannerView } from "./MealPlannerView";
import {
	getEffectiveDietDate,
	getDayRolloverMinutes,
	toLocalDateString,
} from "@diet-tracker/core";
import type { WeightEntry } from "@diet-tracker/core";
import { loadWeightEntries, upsertWeightEntry } from "../utils/weights";
import {
	openLogWeightModalForDate,
	renderDietWeightPanel,
} from "../ui/diet-weight-panel";

export class WeightSidebarView extends ItemView {
	plugin: DietTrackerPlugin;
	private weightEntries: WeightEntry[] = [];
	private weightsFilePath = "";
	private refreshTimer: number | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: DietTrackerPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_WEIGHT_SIDEBAR;
	}

	getDisplayText(): string {
		return "Diet Weight";
	}

	getIcon(): string {
		return "scale";
	}

	async onOpen() {
		this.weightsFilePath = this.plugin.settings.weightsFilePath;
		this.registerVaultWatchers();
		await this.loadAndRender();
	}

	async onClose() {
		if (this.refreshTimer !== null) {
			window.clearTimeout(this.refreshTimer);
		}
	}

	async refresh() {
		await this.loadAndRender();
	}

	private registerVaultWatchers() {
		const debounced = () => {
			if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
			this.refreshTimer = window.setTimeout(() => void this.loadAndRender(), 200);
		};
		this.registerEvent(this.app.vault.on("modify", debounced));
		this.registerEvent(this.app.vault.on("create", debounced));
		this.registerEvent(this.app.vault.on("delete", debounced));
	}

	private getEffectiveDateStr(): string {
		const rollover = getDayRolloverMinutes(this.plugin.settings.dayRolloverTime);
		return toLocalDateString(getEffectiveDietDate(new Date(), rollover));
	}

	private async loadAndRender() {
		this.weightsFilePath = this.plugin.settings.weightsFilePath;
		this.weightEntries = await loadWeightEntries(this.app, this.weightsFilePath);
		this.renderContent();
	}

	private renderContent() {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass("diet-weight-sidebar-view");

		if (Platform.isMobile) {
			containerEl.createEl("p", {
				cls: "diet-weight-sidebar-mobile-hint",
				text: "Weight logging is in Today on mobile.",
			});
			return;
		}

		containerEl.createEl("div", { cls: "diet-weight-sidebar-title", text: "Today" });

		const host = containerEl.createEl("div", { cls: "diet-weight-sidebar-body" });
		renderDietWeightPanel({
			container: host,
			dateStr: this.getEffectiveDateStr(),
			entries: this.weightEntries,
			mode: "sidebar",
			onLog: (d) => this.openLogModal(d),
		});
	}

	private openLogModal(dateStr: string) {
		openLogWeightModalForDate(this.app, dateStr, this.weightEntries, async (entry) => {
			this.weightEntries = await upsertWeightEntry(this.app, this.weightsFilePath, entry);
			this.renderContent();
			await this.refreshMealPlannerWeight();
		});
	}

	private async refreshMealPlannerWeight() {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_MEAL_PLANNER)) {
			if (leaf.view instanceof MealPlannerView) {
				await leaf.view.refreshWeights();
			}
		}
	}
}
