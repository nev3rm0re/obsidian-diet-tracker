import { Notice, setIcon } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { parseIngredientsCSV, type Ingredient } from "@diet-tracker/core";
import {
	parseIngredientServingsCSV,
	type IngredientServingRow,
} from "@diet-tracker/core";
import { migrateLegacyServings } from "@diet-tracker/core";
import { loadWeightEntries } from "../utils/weights";
import { getDayPlanFilePath } from "@diet-tracker/core";
import { parseDayPlan, type DayPlan } from "@diet-tracker/core";
import { getEffectiveDietDate, getDayRolloverMinutes, toLocalDateString } from "@diet-tracker/core";
import { previousIsoWeekRange, shiftIsoWeekRange } from "@diet-tracker/core";
import { listDatesInclusive } from "@diet-tracker/core";
import { buildPeriodReport, type PeriodReport } from "@diet-tracker/core";
import { buildPeriodChartSeries, buildMacroContributors } from "@diet-tracker/core";
import { formatHumanDate } from "@diet-tracker/core";
import { formatMacroValue } from "@diet-tracker/core";
import { openIngredientEditModal } from "../utils/ingredient-editor-modal";
import { parseTargetsCSV, type TargetPhase } from "@diet-tracker/core";
import { formatPeriodRangeLabel } from "@diet-tracker/core";
import { loadInventoryLotsFromVault } from "../utils/inventory-vault";
import {
	formatIngredientStockSummary,
	type InventoryLot,
} from "@diet-tracker/core";
import { mountIconButton } from "../ui/diet-actions";

type TargetsDisplayMode = "total" | "delta";

export class PeriodReportWidget {
	private widgetEl: HTMLElement | null = null;
	private startInput: HTMLInputElement | null = null;
	private endInput: HTMLInputElement | null = null;
	private weekTitleEl: HTMLElement | null = null;
	private reportEl: HTMLElement | null = null;
	private ingredients: Ingredient[] = [];
	private ingredientServings: IngredientServingRow[] = [];
	private targetPhases: TargetPhase[] = [];
	private inventoryLots: InventoryLot[] = [];
	private report: PeriodReport | null = null;
	private targetsMode: TargetsDisplayMode = "delta";

	constructor(
		private container: HTMLElement,
		private plugin: DietTrackerPlugin
	) {}

	async render() {
		this.widgetEl = this.container.createEl("div", { cls: "widget period-report-widget" });

		const header = this.widgetEl.createEl("div", { cls: "widget-header period-report-header" });
		header.createEl("h2", { text: "Period report" });

		const controls = this.widgetEl.createEl("div", { cls: "period-report-controls" });

		const titleRow = controls.createEl("div", { cls: "period-report-title-row" });
		this.weekTitleEl = titleRow.createEl("h3", { cls: "period-report-week-title" });

		const titleNav = titleRow.createEl("div", { cls: "period-report-title-nav" });
		const prevBtn = titleNav.createEl("button", {
			cls: "period-report-week-nav",
			attr: { type: "button", title: "Previous week", "aria-label": "Previous week" },
		});
		setIcon(prevBtn, "chevron-left");
		prevBtn.addEventListener("click", () => {
			const range = this.getRange();
			if (!range) return;
			const r = shiftIsoWeekRange(range.start, -1);
			this.setRange(r.start, r.end);
			void this.refreshReport();
		});

		const nextBtn = titleNav.createEl("button", {
			cls: "period-report-week-nav",
			attr: { type: "button", title: "Next week", "aria-label": "Next week" },
		});
		setIcon(nextBtn, "chevron-right");
		nextBtn.addEventListener("click", () => {
			const range = this.getRange();
			if (!range) return;
			const r = shiftIsoWeekRange(range.start, 1);
			this.setRange(r.start, r.end);
			void this.refreshReport();
		});

		const datesRow = controls.createEl("div", { cls: "period-report-dates-row" });
		this.startInput = datesRow.createEl("input", {
			type: "date",
			cls: "period-report-date-input",
		}) as HTMLInputElement;
		datesRow.createEl("span", { cls: "period-report-range-sep", text: "–" });
		this.endInput = datesRow.createEl("input", {
			type: "date",
			cls: "period-report-date-input",
		}) as HTMLInputElement;

		const onRangeInput = () => {
			this.updateWeekTitle();
			if (this.startInput?.value && this.endInput?.value && this.startInput.value <= this.endInput.value) {
				void this.refreshReport();
			}
		};
		this.startInput.addEventListener("change", onRangeInput);
		this.endInput.addEventListener("change", onRangeInput);

		this.reportEl = this.widgetEl.createEl("div", { cls: "period-report-body" });

		await this.loadIngredients();
		await this.loadTargetPhases();
		this.applyDefaultRange();
		await this.refreshReport();
	}

	destroy() {
		this.widgetEl = null;
	}

	private applyDefaultRange() {
		const r = previousIsoWeekRange();
		this.setRange(r.start, r.end);
	}

	private setRange(start: string, end: string) {
		if (this.startInput) this.startInput.value = start;
		if (this.endInput) this.endInput.value = end;
		this.updateWeekTitle();
	}

	private updateWeekTitle() {
		if (!this.weekTitleEl || !this.startInput?.value || !this.endInput?.value) return;
		if (this.startInput.value > this.endInput.value) {
			this.weekTitleEl.setText("Invalid range");
			return;
		}
		this.weekTitleEl.setText(formatPeriodRangeLabel(this.startInput.value, this.endInput.value));
	}

	private getRange(): { start: string; end: string } | null {
		const start = this.startInput?.value?.trim();
		const end = this.endInput?.value?.trim();
		if (!start || !end) return null;
		if (start > end) {
			new Notice("Start date must be on or before end date");
			return null;
		}
		return { start, end };
	}

	private async loadIngredients() {
		try {
			const path = this.plugin.settings.ingredientsFilePath;
			const file = this.plugin.app.vault.getAbstractFileByPath(path);
			if (file) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.ingredients = parseIngredientsCSV(content);
			} else {
				this.ingredients = [];
			}
		} catch {
			this.ingredients = [];
		}

		try {
			const path = this.plugin.settings.ingredientServingsFilePath;
			const file = this.plugin.app.vault.getAbstractFileByPath(path);
			const rows = file
				? parseIngredientServingsCSV(await this.plugin.app.vault.cachedRead(file as any))
				: [];
			this.ingredientServings = migrateLegacyServings(this.ingredients, rows).rows;
		} catch {
			this.ingredientServings = migrateLegacyServings(this.ingredients, []).rows;
		}
	}

	private async loadTargetPhases() {
		try {
			const path = this.plugin.settings.targetsFilePath;
			const file = this.plugin.app.vault.getAbstractFileByPath(path);
			if (file) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.targetPhases = parseTargetsCSV(content);
			} else {
				this.targetPhases = [];
			}
		} catch {
			this.targetPhases = [];
		}
	}

	private async loadDayPlans(start: string, end: string): Promise<Map<string, DayPlan | null>> {
		const map = new Map<string, DayPlan | null>();
		for (const date of listDatesInclusive(start, end)) {
			const path = getDayPlanFilePath(this.plugin.settings.mealsBasePath, date);
			const file = this.plugin.app.vault.getAbstractFileByPath(path);
			if (file) {
				try {
					const content = await this.plugin.app.vault.cachedRead(file as any);
					map.set(date, parseDayPlan(content));
				} catch {
					map.set(date, null);
				}
			} else {
				map.set(date, null);
			}
		}
		return map;
	}

	private async refreshReport() {
		if (!this.reportEl) return;
		const range = this.getRange();
		if (!range) return;

		this.reportEl.empty();
		this.reportEl.createEl("p", { cls: "period-report-loading", text: "Loading…" });

		await this.loadIngredients();
		await this.loadTargetPhases();
		const [plans, weights, lots] = await Promise.all([
			this.loadDayPlans(range.start, range.end),
			loadWeightEntries(this.plugin.app, this.plugin.settings.weightsFilePath),
			loadInventoryLotsFromVault(this.plugin.app, this.plugin.settings.inventoryLotsFilePath),
		]);
		this.inventoryLots = lots;

		this.report = buildPeriodReport(
			range.start,
			range.end,
			plans,
			weights,
			this.ingredients,
			this.ingredientServings,
			this.targetPhases
		);

		this.reportEl.empty();
		this.renderReport(this.report);
	}

	private renderReport(report: PeriodReport) {
		if (!this.reportEl) return;

		this.renderHero(report);
		this.renderMacroContributors(report);
		this.renderDailyChart(report);
		this.renderDailyTable(report);
		this.renderIngredientsTable(report);
	}

	private renderMacroContributors(report: PeriodReport) {
		const contributors = buildMacroContributors(report, 5);
		const section = this.reportEl!.createEl("div", { cls: "period-report-section period-macro-sources" });
		section.createEl("h3", { text: "Macro sources" });
		for (const [label, rows] of [
			["Protein", contributors.protein],
			["Carbs", contributors.carbs],
			["Fat", contributors.fat],
		] as const) {
			if (rows.length === 0) continue;
			const block = section.createEl("div", { cls: "macro-source-block" });
			block.createEl("h4", { text: label });
			block.createEl("p", {
				text: rows.map(r => `${r.displayName} ${Math.round(r.sharePercent)}%`).join(" · "),
			});
		}
	}

	private renderDailyChart(report: PeriodReport) {
		const section = this.reportEl!.createEl("div", { cls: "period-report-section period-daily-chart" });
		section.createEl("h3", { text: "By day" });
		const series = buildPeriodChartSeries(report);
		const width = 640;
		const height = 200;
		const pad = { top: 16, right: 16, bottom: 28, left: 40 };
		const innerW = width - pad.left - pad.right;
		const innerH = height - pad.top - pad.bottom;
		const points = series.points;
		if (points.length === 0) return;

		const weights = points.map(p => p.weightKg).filter((w): w is number => w !== null);
		const kcals = points.map(p => p.kcalEaten);
		const wMin = weights.length ? Math.min(...weights) - 0.3 : 0;
		const wMax = weights.length ? Math.max(...weights) + 0.3 : 1;
		const kMax = Math.max(...kcals, ...(points[0]?.kcalMax ? [points[0].kcalMax!] : [0]), 1);

		const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
		svg.classList.add("period-report-chart");
		section.appendChild(svg);
		const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
		g.setAttribute("transform", `translate(${pad.left},${pad.top})`);
		svg.appendChild(g);

		points.forEach((p, i) => {
			const x = (i / Math.max(points.length - 1, 1)) * innerW;
			const band = document.createElementNS("http://www.w3.org/2000/svg", "rect");
			band.setAttribute("x", String(x - innerW / points.length / 2));
			band.setAttribute("y", "0");
			band.setAttribute("width", String(innerW / points.length));
			band.setAttribute("height", String(innerH));
			band.setAttribute("class", "period-chart-day-band");
			band.style.cursor = "pointer";
			band.addEventListener("click", () => void this.plugin.openDayPlan(p.date));
			g.appendChild(band);

			if (p.kcalEaten > 0) {
				const h = (p.kcalEaten / kMax) * innerH;
				const bar = document.createElementNS("http://www.w3.org/2000/svg", "rect");
				bar.setAttribute("x", String(x - 6));
				bar.setAttribute("y", String(innerH - h));
				bar.setAttribute("width", "12");
				bar.setAttribute("height", String(h));
				bar.setAttribute("class", "period-chart-kcal-bar");
				g.appendChild(bar);
			}

			if (p.weightKg !== null && weights.length) {
				const y = innerH - ((p.weightKg - wMin) / (wMax - wMin)) * innerH;
				const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
				dot.setAttribute("cx", String(x));
				dot.setAttribute("cy", String(y));
				dot.setAttribute("r", "4");
				dot.setAttribute("class", "period-chart-weight-dot");
				g.appendChild(dot);
			}
		});
	}

	private renderHero(report: PeriodReport) {
		const hero = this.reportEl!.createEl("div", { cls: "period-report-hero" });
		const eatenCol = hero.createEl("div", { cls: "period-report-hero-col" });

		const eatenSub =
			report.daysWithFood > 0
				? this.formatMacroLine(report.totalEaten.protein, report.totalEaten.fat, report.totalEaten.carbs)
				: "No logged food in range";

		this.renderMetricBlock(
			eatenCol,
			"Total eaten",
			report.totalEaten.kcal > 0 ? `${formatMacroValue(report.totalEaten.kcal, 0)} kcal` : "—",
			eatenSub
		);

		const dayCount = report.days.length || 1;
		const avgSub =
			report.avgDailyKcal !== null && report.daysWithFood > 0
				? this.formatMacroLine(
						report.totalEaten.protein / dayCount,
						report.totalEaten.fat / dayCount,
						report.totalEaten.carbs / dayCount
					)
				: `${report.daysWithFood} days with food logged`;

		this.renderMetricBlock(
			eatenCol,
			"Avg / day",
			report.avgDailyKcal !== null ? `${formatMacroValue(report.avgDailyKcal, 0)} kcal` : "—",
			avgSub
		);

		if (report.weightStartKg !== null || report.weightEndKg !== null) {
			const weightCol = hero.createEl("div", { cls: "period-report-hero-col" });
			const delta =
				report.weightDeltaKg !== null
					? `${report.weightDeltaKg >= 0 ? "+" : ""}${report.weightDeltaKg.toFixed(2)} kg`
					: "—";
			const sub =
				report.weightStartKg !== null && report.weightEndKg !== null
					? `${report.weightStartKg.toFixed(1)} → ${report.weightEndKg.toFixed(1)} kg`
					: "No weigh-ins at range edges";
			this.renderMetricBlock(weightCol, "Week weight Δ", delta, sub);
		}

		const targetsCol = hero.createEl("div", { cls: "period-report-hero-col period-report-hero-targets" });
		this.renderTargetsBlock(targetsCol, report);
	}

	private renderTargetsBlock(parent: HTMLElement, report: PeriodReport) {
		const block = parent.createEl("div", { cls: "period-report-metric-block period-report-targets-block" });

		const head = block.createEl("div", { cls: "period-report-metric-head" });
		head.createEl("span", { cls: "period-report-metric-label", text: "Targets" });

		const modeToggle = head.createEl("div", { cls: "period-report-targets-mode" });
		this.renderModeButton(modeToggle, "Total", "total");
		this.renderModeButton(modeToggle, "Diff", "delta");

		const targets = report.targets;
		if (!targets) {
			block.createEl("div", { cls: "period-report-metric-value", text: "—" });
			block.createEl("div", {
				cls: "period-report-metric-sub",
				text: "No targets for this range",
			});
			return;
		}

		const eaten = report.totalEaten;
		let kcalValue: string;
		let macroSub: string;

		if (this.targetsMode === "total") {
			kcalValue =
				targets.weeklyKcalMax !== null && targets.weeklyKcalMax !== targets.weeklyKcalMin
					? `${formatMacroValue(targets.weeklyKcalMin, 0)}–${formatMacroValue(targets.weeklyKcalMax, 0)} kcal`
					: `${formatMacroValue(targets.weeklyKcalMin, 0)} kcal`;
			macroSub = this.formatMacroLine(targets.weeklyProteinMin, targets.weeklyFatMin, targets.weeklyCarbsMin);
		} else {
			kcalValue = this.formatDelta(eaten.kcal, targets.weeklyKcalMin, " kcal", 0);
			macroSub = this.formatMacroLine(
				eaten.protein - targets.weeklyProteinMin,
				eaten.fat - targets.weeklyFatMin,
				eaten.carbs - targets.weeklyCarbsMin,
				true
			);
		}

		block.createEl("div", { cls: "period-report-metric-value", text: kcalValue });
		block.createEl("div", { cls: "period-report-metric-sub", text: macroSub });

		const phaseSub = [
			targets.phase,
			targets.restDays ? `${targets.restDays} rest` : "",
			targets.trainingDays ? `${targets.trainingDays} training` : "",
		]
			.filter(Boolean)
			.join(" · ");
		if (phaseSub) {
			block.createEl("div", { cls: "period-report-metric-meta", text: phaseSub });
		}
	}

	private renderModeButton(parent: HTMLElement, label: string, mode: TargetsDisplayMode) {
		const btn = parent.createEl("button", {
			cls: `period-report-mode-btn${this.targetsMode === mode ? " is-active" : ""}`,
			text: label,
			attr: { type: "button" },
		});
		btn.addEventListener("click", () => {
			if (this.targetsMode === mode) return;
			this.targetsMode = mode;
			if (this.report) {
				this.reportEl!.empty();
				this.renderReport(this.report);
			}
		});
	}

	private renderMetricBlock(
		parent: HTMLElement,
		label: string,
		value: string,
		sub: string
	) {
		const block = parent.createEl("div", { cls: "period-report-metric-block" });
		block.createEl("div", { cls: "period-report-metric-label", text: label });
		block.createEl("div", { cls: "period-report-metric-value", text: value });
		block.createEl("div", { cls: "period-report-metric-sub", text: sub });
	}

	private formatMacroLine(protein: number, fat: number, carbs: number, signed = false): string {
		if (signed) {
			return `${this.formatSigned(protein)}g P · ${this.formatSigned(fat)}g F · ${this.formatSigned(carbs)}g C`;
		}
		return `${formatMacroValue(protein)}g P · ${formatMacroValue(fat)}g F · ${formatMacroValue(carbs)}g C`;
	}

	private formatSigned(value: number): string {
		const rounded = formatMacroValue(value);
		if (value > 0) return `+${rounded}`;
		return rounded;
	}

	private formatDelta(actual: number, target: number, unit: string, decimals = 0): string {
		const d = actual - target;
		const sign = d >= 0 ? "+" : "";
		return `${sign}${formatMacroValue(d, decimals)}${unit}`;
	}

	private renderDailyTable(report: PeriodReport) {
		const section = this.reportEl!.createEl("div", { cls: "period-report-section" });
		section.createEl("h3", { text: "By day" });

		const table = section.createEl("table", { cls: "period-report-table macros-table" });
		const thead = table.createEl("thead");
		const headRow = thead.createEl("tr");
		for (const col of ["Date", "Eaten kcal", "Weight kg", "Δ vs prev"]) {
			headRow.createEl("th", { text: col });
		}

		const tbody = table.createEl("tbody");
		for (const day of report.days) {
			const tr = tbody.createEl("tr", { cls: "period-report-day-row" });
			const dateTd = tr.createEl("td");
			dateTd.createSpan({ text: formatHumanDate(day.date) });
			const navBtn = dateTd.createEl("button", {
				cls: "diet-btn-chip diet-btn-chip-day period-day-nav-btn",
				text: "→",
				attr: { type: "button", title: `Open ${day.date}` },
			});
			navBtn.addEventListener("click", () => {
				void this.plugin.openDayPlan(day.date);
			});
			tr.createEl("td", {
				cls: "col-macro",
				text: day.eaten.kcal > 0 ? formatMacroValue(day.eaten.kcal, 0) : "—",
			});
			tr.createEl("td", {
				cls: "col-macro",
				text: day.weightKg !== null ? day.weightKg.toFixed(2) : "—",
			});
			const deltaTd = tr.createEl("td", { cls: "col-macro" });
			if (day.weightDeltaFromPrevious !== null) {
				const d = day.weightDeltaFromPrevious;
				deltaTd.setText(`${d >= 0 ? "+" : ""}${d.toFixed(2)}`);
			} else {
				deltaTd.setText("—");
			}
		}
	}

	private renderIngredientsTable(report: PeriodReport) {
		const section = this.reportEl!.createEl("div", { cls: "period-report-section" });
		section.createEl("h3", { text: "Ingredients eaten" });

		if (report.ingredients.length === 0) {
			section.createEl("p", { cls: "empty-message", text: "No logged ingredients in this period." });
			return;
		}

		const table = section.createEl("table", { cls: "period-report-table macros-table" });
		const thead = table.createEl("thead");
		const headRow = thead.createEl("tr");
		for (const col of ["Ingredient", "Amount", "In stock", "kcal", "P", "F", "C", ""]) {
			const cls =
				col === "Ingredient"
					? "col-ingredient"
					: col === "In stock"
						? "col-stock"
						: col === ""
							? "col-actions"
							: "col-macro";
			headRow.createEl("th", { text: col, cls });
		}

		const tbody = table.createEl("tbody");
		for (const row of report.ingredients) {
			const tr = tbody.createEl("tr");
			const nameTd = tr.createEl("td", { cls: "col-ingredient" });
			const nameBtn = nameTd.createEl("button", {
				cls: "diet-btn-chip diet-btn-chip-ingredient",
				text: row.displayName,
				attr: {
					type: "button",
					title: "Edit ingredient (⌘/Ctrl+click to open in Ingredients view)",
				},
			});
			nameBtn.addEventListener("click", (ev) => {
				if (ev.metaKey || ev.ctrlKey) {
					void this.plugin.openIngredientsFiltered(row.ingredientId);
					return;
				}
				if (confirm(`Add ${row.displayName} (${row.quantityLabel}) to shopping list?`)) {
					void this.plugin.addToShoppingList(row.ingredientId, { quantity: 1 });
				}
			});
			tr.createEl("td", { text: row.quantityLabel });
			tr.createEl("td", {
				cls: "col-stock",
				text: formatIngredientStockSummary(this.inventoryLots, row.ingredientId),
			});
			tr.createEl("td", { cls: "col-macro", text: formatMacroValue(row.kcal, 0) });
			tr.createEl("td", { cls: "col-macro", text: formatMacroValue(row.protein) });
			tr.createEl("td", { cls: "col-macro", text: formatMacroValue(row.fat) });
			tr.createEl("td", { cls: "col-macro", text: formatMacroValue(row.carbs) });

			const actionsTd = tr.createEl("td", { cls: "col-actions" });
			mountIconButton(actionsTd, {
				label: "Add to shopping list",
				icon: "shopping-cart",
				title: "Add to shopping list",
				onClick: () => {
					void this.plugin.addToShoppingList(row.ingredientId);
				},
			});
		}
	}
}
