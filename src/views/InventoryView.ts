import { ItemView, WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { VIEW_TYPE_INVENTORY } from "../diet-tracker-nav";
import { mountDietTrackerViewShell } from "../ui/diet-view-layout";
import { InventoryDatabase } from "../widgets/InventoryDatabase";

export { VIEW_TYPE_INVENTORY };

export class InventoryView extends ItemView {
	plugin: DietTrackerPlugin;
	private inventoryWidget: InventoryDatabase | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: DietTrackerPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_INVENTORY;
	}

	getDisplayText(): string {
		return "Inventory Lots";
	}

	getIcon(): string {
		return "refrigerator";
	}

	async onOpen() {
		const { contentEl } = mountDietTrackerViewShell(
			this.contentEl,
			this.plugin,
			VIEW_TYPE_INVENTORY,
			this.leaf,
			{
				viewClass: "diet-tracker-inventory-view",
				title: "Inventory Lots",
				fillHeight: true,
			}
		);

		this.inventoryWidget = new InventoryDatabase(contentEl, this.plugin);
		await this.inventoryWidget.render();

		const pendingIngredientId = this.plugin.takePendingInventoryAdd();
		if (pendingIngredientId) {
			this.inventoryWidget.openAddModalForIngredient(pendingIngredientId);
		}
	}

	async onClose() {
		if (this.inventoryWidget) {
			this.inventoryWidget.destroy();
		}
	}
}
