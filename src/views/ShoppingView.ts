import { ItemView, WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { VIEW_TYPE_SHOPPING } from "../diet-tracker-nav";
import { mountDietTrackerViewShell } from "../ui/diet-view-layout";
import { ShoppingListWidget } from "../widgets/ShoppingListWidget";

export { VIEW_TYPE_SHOPPING };

export class ShoppingView extends ItemView {
	plugin: DietTrackerPlugin;
	private shoppingWidget: ShoppingListWidget | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: DietTrackerPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_SHOPPING;
	}

	getDisplayText(): string {
		return "Shopping List";
	}

	getIcon(): string {
		return "shopping-cart";
	}

	async onOpen() {
		const { contentEl } = mountDietTrackerViewShell(
			this.contentEl,
			this.plugin,
			VIEW_TYPE_SHOPPING,
			this.leaf,
			{
				viewClass: "diet-tracker-shopping-view",
				title: "Shopping",
				fillHeight: true,
			}
		);

		this.shoppingWidget = new ShoppingListWidget(contentEl, this.plugin);
		await this.shoppingWidget.render();
	}

	async onClose() {
		if (this.shoppingWidget) {
			this.shoppingWidget.destroy();
		}
	}

	async refresh() {
		await this.shoppingWidget?.refresh();
	}
}
