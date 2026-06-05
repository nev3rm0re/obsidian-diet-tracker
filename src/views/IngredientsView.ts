import { ItemView, WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { VIEW_TYPE_INGREDIENTS } from "../diet-tracker-nav";
import { mountDietTrackerViewShell } from "../ui/diet-view-layout";
import { IngredientsDatabase } from "../widgets/IngredientsDatabase";

export { VIEW_TYPE_INGREDIENTS };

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
		const { contentEl } = mountDietTrackerViewShell(
			this.contentEl,
			this.plugin,
			VIEW_TYPE_INGREDIENTS,
			this.leaf,
			{
				viewClass: "diet-tracker-ingredients-view",
				title: "Ingredients Database",
				fillHeight: true,
			}
		);

		this.ingredientsWidget = new IngredientsDatabase(contentEl, this.plugin, this.leaf);
		await this.ingredientsWidget.render();
	}

	async onClose() {
		if (this.ingredientsWidget) {
			this.ingredientsWidget.destroy();
		}
	}

	applyPendingSearch() {
		this.ingredientsWidget?.applyPendingSearch();
	}
}
