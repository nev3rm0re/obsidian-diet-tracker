import { ItemView, WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { WeightTrackerWidget } from "../widgets/WeightTracker";

export const VIEW_TYPE_DASHBOARD = "diet-tracker-dashboard";

export class DashboardView extends ItemView {
	plugin: DietTrackerPlugin;
	private weightWidget: WeightTrackerWidget | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: DietTrackerPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_DASHBOARD;
	}

	getDisplayText(): string {
		return "Diet Tracker";
	}

	getIcon(): string {
		return "apple";
	}

	async onOpen() {
		const container = this.containerEl.children[1];
		container.empty();
		container.addClass("diet-tracker-dashboard");

		const header = container.createEl("div", { cls: "dashboard-header" });
		header.createEl("h1", { text: "Diet Tracker Dashboard" });

		const widgetsContainer = container.createEl("div", { cls: "widgets-container" });

		this.weightWidget = new WeightTrackerWidget(widgetsContainer, this.plugin);
		await this.weightWidget.render();
	}

	async onClose() {
		if (this.weightWidget) {
			this.weightWidget.destroy();
		}
	}
}
