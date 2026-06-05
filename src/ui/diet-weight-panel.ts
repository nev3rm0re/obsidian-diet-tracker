import type { App } from "obsidian";
import type { WeightEntry } from "@diet-tracker/core";
import {
	get14DayAverageForDate,
	get7DayAverageForDate,
	getLatestWeightKg,
	getWeightDeltaVsPreviousDay,
	getWeightForDate,
} from "../utils/weights";
import { renderWeightSparkline } from "../utils/weight-chart";

export type DietWeightPanelMode = "full" | "compact" | "sidebar";

export interface DietWeightPanelOptions {
	container: HTMLElement;
	dateStr: string;
	entries: WeightEntry[];
	onLog: (dateStr: string) => void;
	mode: DietWeightPanelMode;
}

export function renderDietWeightPanel(options: DietWeightPanelOptions): void {
	const { container, dateStr, entries, onLog, mode } = options;
	container.empty();

	const panel = container.createEl("div", {
		cls: `diet-weight-panel diet-weight-panel--${mode}`,
	});

	const entry = getWeightForDate(entries, dateStr);
	const { delta } = getWeightDeltaVsPreviousDay(entries, dateStr);

	if (mode === "compact") {
		renderCompactRow(panel, dateStr, entry, delta, onLog);
		return;
	}

	const weightRow = panel.createEl("div", { cls: "planner-weight-row" });
	weightRow.createEl("span", { cls: "planner-weight-label", text: "Weight" });
	const weightContent = weightRow.createEl("div", { cls: "planner-weight-content" });

	if (entry) {
		weightContent.createEl("span", {
			cls: "planner-weight-value",
			text: `${entry.weight_kg.toFixed(2)} kg`,
		});
	} else {
		const logBtn = weightContent.createEl("button", { cls: "planner-weight-log-btn", text: "Log" });
		logBtn.addEventListener("click", () => onLog(dateStr));
	}

	if (delta !== null) {
		weightContent.createEl("span", {
			cls: `planner-weight-delta ${delta > 0 ? "trend-up" : delta < 0 ? "trend-down" : "trend-neutral"}`,
			text: `${delta > 0 ? "▲" : delta < 0 ? "▼" : "●"} ${Math.abs(delta).toFixed(2)}`,
		}).setAttribute("title", "Change vs previous logged day");
	}

	if (mode === "full") {
		const avg7 = get7DayAverageForDate(entries, dateStr);
		const avg14 = get14DayAverageForDate(entries, dateStr);
		if (avg7 !== null) {
			renderTrendRow(panel, "Trend (7d)", avg7, entry);
		}
		if (avg14 !== null) {
			renderTrendRow(panel, "Trend (14d)", avg14, entry);
		}

		const sparklineHost = panel.createEl("div", { cls: "planner-weight-chart-host" });
		renderWeightSparkline(sparklineHost, entries, 14, dateStr);
		return;
	}

	// sidebar: value row + optional edit when logged
	if (entry) {
		const editBtn = weightContent.createEl("button", {
			cls: "planner-weight-log-btn planner-weight-edit-btn",
			text: "Edit",
		});
		editBtn.addEventListener("click", () => onLog(dateStr));
	}
}

function renderCompactRow(
	panel: HTMLElement,
	dateStr: string,
	entry: ReturnType<typeof getWeightForDate>,
	delta: number | null,
	onLog: (dateStr: string) => void
) {
	panel.addClass("planner-weight-panel-compact");
	const row = panel.createEl("div", { cls: "planner-weight-row planner-weight-row-compact" });
	row.createEl("span", { cls: "planner-weight-label", text: "Weight" });

	const content = row.createEl("div", { cls: "planner-weight-content" });
	if (entry) {
		content.createEl("span", {
			cls: "planner-weight-value",
			text: `${entry.weight_kg.toFixed(2)} kg`,
		});
		if (delta !== null) {
			content.createEl("span", {
				cls: `planner-weight-delta ${delta > 0 ? "trend-up" : delta < 0 ? "trend-down" : "trend-neutral"}`,
				text: `${delta > 0 ? "▲" : delta < 0 ? "▼" : "●"} ${Math.abs(delta).toFixed(2)}`,
			});
		}
		content.addEventListener("click", () => onLog(dateStr));
		content.addClass("planner-weight-content--clickable");
	} else {
		const logBtn = content.createEl("button", { cls: "planner-weight-log-btn", text: "Log" });
		logBtn.addEventListener("click", () => onLog(dateStr));
	}
}

function renderTrendRow(
	panel: HTMLElement,
	label: string,
	average: number,
	entry: ReturnType<typeof getWeightForDate>
) {
	const trendRow = panel.createEl("div", { cls: "planner-weight-row planner-weight-trend-row" });
	trendRow.createEl("span", { cls: "planner-weight-label planner-trend-label", text: label });
	const trendContent = trendRow.createEl("div", { cls: "planner-weight-content planner-weight-trend-content" });
	trendContent.setText(`${average.toFixed(2)} kg`);
	if (entry) {
		const vsAvg = entry.weight_kg - average;
		if (Math.abs(vsAvg) >= 0.01) {
			trendContent.createEl("span", {
				cls: `planner-weight-trend-delta ${vsAvg > 0 ? "trend-up" : "trend-down"}`,
				text: `${vsAvg > 0 ? "▲" : "▼"} ${Math.abs(vsAvg).toFixed(2)} kg`,
			});
		}
	}
}

export function openLogWeightModalForDate(
	app: App,
	dateStr: string,
	entries: WeightEntry[],
	onSave: (entry: WeightEntry) => Promise<void>
): void {
	// Lazy import keeps panel util free of circular deps with MealPlanner
	void import("../widgets/log-weight-modal").then(({ LogWeightModal }) => {
		new LogWeightModal(app, {
			date: dateStr,
			defaultWeightKg: getLatestWeightKg(entries),
			onSave,
		}).open();
	});
}
