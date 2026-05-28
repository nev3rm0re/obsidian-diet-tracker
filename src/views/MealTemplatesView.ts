import { ItemView, WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { VIEW_TYPE_MEAL_TEMPLATES } from "../diet-tracker-nav";
import { mountDietTrackerViewShell } from "../ui/diet-view-layout";
import { TemplateBrowser } from "../widgets/TemplateBrowser";

export { VIEW_TYPE_MEAL_TEMPLATES };

export class MealTemplatesView extends ItemView {
	plugin: DietTrackerPlugin;
	private templateBrowser: TemplateBrowser | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: DietTrackerPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_MEAL_TEMPLATES;
	}

	getDisplayText(): string {
		return "Template Browser";
	}

	getIcon(): string {
		return "layout-template";
	}

	async onOpen() {
		const { contentEl } = mountDietTrackerViewShell(
			this.contentEl,
			this.plugin,
			VIEW_TYPE_MEAL_TEMPLATES,
			this.leaf,
			{
				viewClass: "diet-tracker-meal-templates-view",
				title: "Template Browser",
				fillHeight: true,
			}
		);

		this.templateBrowser = new TemplateBrowser(contentEl, this.plugin, { showPageTitle: false });
		await this.templateBrowser.render();
	}

	async onClose() {
		if (this.templateBrowser) {
			this.templateBrowser.destroy();
		}
	}
}
