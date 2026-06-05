import { ItemView, WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { VIEW_TYPE_WEIGHT } from "../diet-tracker-nav";
import { mountDietTrackerViewShell } from "../ui/diet-view-layout";
import { WeightTrackerWidget } from "../widgets/WeightTracker";

export { VIEW_TYPE_WEIGHT };

export class WeightView extends ItemView {
	plugin: DietTrackerPlugin;
	private weightWidget: WeightTrackerWidget | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: DietTrackerPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_WEIGHT;
	}

	getDisplayText(): string {
		return "Weight Tracker";
	}

	getIcon(): string {
		return "scale";
	}

	async onOpen() {
		const { contentEl } = mountDietTrackerViewShell(
			this.contentEl,
			this.plugin,
			VIEW_TYPE_WEIGHT,
			this.leaf,
			{ viewClass: "diet-tracker-weight-view", title: "Weight" }
		);

		const widgetsContainer = contentEl.createEl("div", { cls: "widgets-container" });
		this.weightWidget = new WeightTrackerWidget(widgetsContainer, this.plugin);
		await this.weightWidget.render();
	}

	async onClose() {
		if (this.weightWidget) {
			this.weightWidget.destroy();
		}
	}
}
