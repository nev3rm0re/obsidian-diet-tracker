import { ItemView, WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { InventoryDatabase } from "../widgets/InventoryDatabase";

export const VIEW_TYPE_INVENTORY = "diet-tracker-inventory";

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
		return "Food Inventory";
	}

	getIcon(): string {
		return "refrigerator";
	}

	async onOpen() {
		const container = this.containerEl.children[1];
		container.empty();
		container.addClass("diet-tracker-inventory-view");

		const header = container.createEl("div", { cls: "view-header" });
		header.createEl("h1", { text: "Food Inventory" });

		const content = container.createEl("div", { cls: "view-content" });

		this.inventoryWidget = new InventoryDatabase(content, this.plugin);
		await this.inventoryWidget.render();
	}

	async onClose() {
		if (this.inventoryWidget) {
			this.inventoryWidget.destroy();
		}
	}
}
