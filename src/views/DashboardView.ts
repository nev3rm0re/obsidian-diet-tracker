import { ItemView, WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { VIEW_TYPE_DASHBOARD } from "../diet-tracker-nav";
import { mountDietTrackerViewShell } from "../ui/diet-view-layout";
import { MonthCalendarWidget } from "../widgets/MonthCalendarWidget";
import { PeriodReportWidget } from "../widgets/PeriodReportWidget";

export { VIEW_TYPE_DASHBOARD };

export class DashboardView extends ItemView {
	plugin: DietTrackerPlugin;
	private calendarWidget: MonthCalendarWidget | null = null;
	private periodReportWidget: PeriodReportWidget | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: DietTrackerPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_DASHBOARD;
	}

	getDisplayText(): string {
		return "Diet Dashboard";
	}

	getIcon(): string {
		return "layout-dashboard";
	}

	async onOpen() {
		const { contentEl } = mountDietTrackerViewShell(
			this.contentEl,
			this.plugin,
			VIEW_TYPE_DASHBOARD,
			this.leaf,
			{ viewClass: "diet-tracker-dashboard", title: "Dashboard" }
		);

		const widgetsContainer = contentEl.createEl("div", { cls: "widgets-container dashboard-widgets" });
		this.calendarWidget = new MonthCalendarWidget(widgetsContainer, this.plugin);
		await this.calendarWidget.render();

		this.periodReportWidget = new PeriodReportWidget(widgetsContainer, this.plugin);
		await this.periodReportWidget.render();
	}

	async onClose() {
		this.calendarWidget?.destroy();
		this.calendarWidget = null;
		this.periodReportWidget?.destroy();
		this.periodReportWidget = null;
	}
}
