import { ItemView, WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { IngredientsDatabase } from "../widgets/IngredientsDatabase";

export const VIEW_TYPE_INGREDIENTS = "diet-tracker-ingredients";

export class IngredientsView extends ItemView {
	plugin: DietTrackerPlugin;
	private ingredientsWidget: IngredientsDatabase | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: DietTrackerPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_INGREDIENTS;
	}

	getDisplayText(): string {
		return "Ingredients Database";
	}

	getIcon(): string {
		return "salad";
	}

	async onOpen() {
		const container = this.containerEl.children[1];
		container.empty();
		container.addClass("diet-tracker-ingredients-view");

		const header = container.createEl("div", { cls: "view-header" });
		header.createEl("h1", { text: "Ingredients Database" });

		const content = container.createEl("div", { cls: "view-content" });

		this.ingredientsWidget = new IngredientsDatabase(content, this.plugin);
		await this.ingredientsWidget.render();
	}

	async onClose() {
		if (this.ingredientsWidget) {
			this.ingredientsWidget.destroy();
		}
	}
}
