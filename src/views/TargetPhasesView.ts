import { ItemView, WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { VIEW_TYPE_TARGET_PHASES } from "../diet-tracker-nav";
import { mountDietTrackerViewShell } from "../ui/diet-view-layout";
import { TargetPhasesManager } from "../widgets/TargetPhasesManager";

export { VIEW_TYPE_TARGET_PHASES };

export class TargetPhasesView extends ItemView {
	plugin: DietTrackerPlugin;
	private manager: TargetPhasesManager | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: DietTrackerPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_TARGET_PHASES;
	}

	getDisplayText(): string {
		return "Target Phases";
	}

	getIcon(): string {
		return "target";
	}

	async onOpen() {
		const { contentEl } = mountDietTrackerViewShell(
			this.contentEl,
			this.plugin,
			VIEW_TYPE_TARGET_PHASES,
			this.leaf,
			{
				viewClass: "diet-tracker-target-phases-view",
				title: "Target Phases",
			}
		);

		this.manager = new TargetPhasesManager(contentEl, this.plugin, { showPageTitle: false });
		await this.manager.render();
	}

	async onClose() {
		if (this.manager) {
			this.manager.destroy();
		}
	}
}
