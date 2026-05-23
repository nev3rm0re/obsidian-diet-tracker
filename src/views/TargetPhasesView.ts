import { ItemView, WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { TargetPhasesManager } from "../widgets/TargetPhasesManager";

export const VIEW_TYPE_TARGET_PHASES = "diet-tracker-target-phases-view";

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
		const container = this.containerEl.children[1];
		container.empty();
		container.addClass("diet-tracker-target-phases-view");

		this.manager = new TargetPhasesManager(container as HTMLElement, this.plugin);
		await this.manager.render();
	}

	async onClose() {
		if (this.manager) {
			this.manager.destroy();
		}
	}
}
