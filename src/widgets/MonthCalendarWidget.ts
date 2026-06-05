import { setIcon, TFile, type EventRef } from "obsidian";
import type DietTrackerPlugin from "../../main";
import {
	calendarMonthGrid,
	DAY_TYPE_CALENDAR_ICON,
	dayPlanDatesInMonth,
	dayTypeCalendarLabel,
	getDayPlanFilePath,
	monthYearLabel
} from "@diet-tracker/core";
import { parseDayPlan, type DayType } from "@diet-tracker/core";
import { getDayRolloverMinutes, getEffectiveDietDate, toLocalDateString } from "@diet-tracker/core";
import { isoWeekForCalendarRow } from "@diet-tracker/core";

export class MonthCalendarWidget {
	private widgetEl: HTMLElement | null = null;
	private displayYear: number;
	private displayMonth: number;
	private fileWatcherRefs: EventRef[] = [];
	private paintGrid: HTMLElement | null = null;
	private paintMonthTitle: HTMLElement | null = null;

	constructor(
		private container: HTMLElement,
		private plugin: DietTrackerPlugin
	) {
		const today = getEffectiveDietDate(
			new Date(),
			getDayRolloverMinutes(plugin.settings.dayRolloverTime)
		);
		this.displayYear = today.getFullYear();
		this.displayMonth = today.getMonth();
	}

	async render() {
		this.widgetEl = this.container.createEl("div", {
			cls: "widget dashboard-month-calendar-widget"
		});

		const header = this.widgetEl.createEl("div", { cls: "widget-header" });
		header.createEl("h2", { text: "Calendar" });

		const nav = header.createEl("div", { cls: "dashboard-calendar-nav" });
		const prevBtn = nav.createEl("button", {
			cls: "diet-btn-icon",
			attr: { type: "button", "aria-label": "Previous month", title: "Previous month" }
		});
		setIcon(prevBtn, "chevron-left");
		const nextBtn = nav.createEl("button", {
			cls: "diet-btn-icon",
			attr: { type: "button", "aria-label": "Next month", title: "Next month" }
		});
		setIcon(nextBtn, "chevron-right");

		const monthTitle = header.createEl("span", { cls: "dashboard-calendar-month-title" });

		const content = this.widgetEl.createEl("div", { cls: "widget-content dashboard-calendar-content" });
		const grid = content.createEl("div", {
			cls: "dashboard-calendar",
			attr: { role: "grid", "aria-label": "Diet day calendar" }
		});

		prevBtn.addEventListener("click", () => {
			this.shiftMonth(-1);
			void this.paint(grid, monthTitle);
		});
		nextBtn.addEventListener("click", () => {
			this.shiftMonth(1);
			void this.paint(grid, monthTitle);
		});

		this.paintGrid = grid;
		this.paintMonthTitle = monthTitle;
		await this.paint(grid, monthTitle);
		this.registerFileWatcher();
	}

	destroy() {
		for (const ref of this.fileWatcherRefs) {
			this.plugin.app.vault.offref(ref);
		}
		this.fileWatcherRefs = [];
		this.widgetEl?.remove();
		this.widgetEl = null;
	}

	private shiftMonth(delta: number) {
		const d = new Date(this.displayYear, this.displayMonth + delta, 1);
		this.displayYear = d.getFullYear();
		this.displayMonth = d.getMonth();
	}

	private getDietTodayStr(): string {
		const rollover = getDayRolloverMinutes(this.plugin.settings.dayRolloverTime);
		return toLocalDateString(getEffectiveDietDate(new Date(), rollover));
	}

	private listVaultDayPlanPaths(): string[] {
		const base = this.plugin.settings.mealsBasePath;
		return this.plugin.app.vault
			.getFiles()
			.filter(f => f.path.startsWith(`${base}/`) && f.extension === "json")
			.map(f => f.path);
	}

	private registerFileWatcher() {
		const mealsBase = this.plugin.settings.mealsBasePath;
		const reviewsBase = this.plugin.settings.weekReviewsFolder.replace(/\/+$/, "");
		const refresh = (path: string) => {
			if (!path.startsWith(mealsBase) && !path.startsWith(reviewsBase)) return;
			if (this.paintGrid && this.paintMonthTitle) {
				void this.paint(this.paintGrid, this.paintMonthTitle);
			}
		};

		const track = (ref: EventRef) => {
			this.fileWatcherRefs.push(ref);
			this.plugin.registerEvent(ref);
		};

		track(this.plugin.app.vault.on("create", file => refresh(file.path)));
		track(this.plugin.app.vault.on("modify", file => refresh(file.path)));
		track(this.plugin.app.vault.on("delete", file => refresh(file.path)));
		track(
			this.plugin.app.vault.on("rename", (file, oldPath) => {
				refresh(file.path);
				refresh(oldPath);
			})
		);
	}

	private async loadDayTypesInMonth(entryDates: Set<string>): Promise<Map<string, DayType>> {
		const map = new Map<string, DayType>();
		const base = this.plugin.settings.mealsBasePath;
		const { vault } = this.plugin.app;

		for (const dateStr of entryDates) {
			const file = vault.getAbstractFileByPath(getDayPlanFilePath(base, dateStr));
			if (!(file instanceof TFile)) continue;
			const content = await vault.cachedRead(file);
			const plan = parseDayPlan(content);
			if (plan) map.set(dateStr, plan.dayType);
		}
		return map;
	}

	private async paint(grid: HTMLElement, monthTitle: HTMLElement) {
		monthTitle.setText(monthYearLabel(this.displayYear, this.displayMonth));

		const paths = this.listVaultDayPlanPaths();
		const entryDates = dayPlanDatesInMonth(
			paths,
			this.plugin.settings.mealsBasePath,
			this.displayYear,
			this.displayMonth
		);
		const dayTypes = await this.loadDayTypesInMonth(entryDates);
		const dietToday = this.getDietTodayStr();
		const weeks = calendarMonthGrid(this.displayYear, this.displayMonth);

		grid.empty();

		const weekdays = grid.createEl("div", { cls: "dashboard-calendar-weekdays", attr: { role: "row" } });
		weekdays.createEl("div", {
			cls: "dashboard-calendar-weekday dashboard-calendar-weekday--week-col",
			text: "Wk",
			attr: { role: "columnheader" }
		});
		for (const label of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) {
			weekdays.createEl("div", {
				cls: "dashboard-calendar-weekday",
				text: label,
				attr: { role: "columnheader" }
			});
		}

		for (const week of weeks) {
			const row = grid.createEl("div", { cls: "dashboard-calendar-week", attr: { role: "row" } });
			const isoWeek = isoWeekForCalendarRow(week);
			if (isoWeek) {
				const weekBtn = row.createEl("button", {
					cls: "dashboard-calendar-week-num",
					text: String(isoWeek.isoWeek),
					attr: {
						type: "button",
						title: `Week ${isoWeek.isoWeek}, ${isoWeek.isoYear}`,
						"aria-label": `Open week ${isoWeek.isoWeek} review, ${isoWeek.isoYear}`
					}
				});
				weekBtn.addEventListener("click", () => {
					void this.plugin.openWeekReview(isoWeek.isoYear, isoWeek.isoWeek);
				});
			} else {
				row.createEl("div", { cls: "dashboard-calendar-week-num dashboard-calendar-week-num--empty" });
			}

			for (const dateStr of week) {
				if (!dateStr) {
					row.createEl("div", { cls: "dashboard-calendar-day dashboard-calendar-day--empty" });
					continue;
				}

				const dayNum = parseInt(dateStr.slice(8), 10);
				const hasEntry = entryDates.has(dateStr);
				const dayType = dayTypes.get(dateStr);
				const isToday = dateStr === dietToday;

				const ariaParts = [`${dayNum}`];
				if (hasEntry && dayType) ariaParts.push(dayTypeCalendarLabel(dayType));
				else if (hasEntry) ariaParts.push("has plan");
				else ariaParts.push("no plan");
				if (isToday) ariaParts.push("today");

				const btn = row.createEl("button", {
					cls: [
						"dashboard-calendar-day",
						hasEntry ? "dashboard-calendar-day--has-entry" : "",
						dayType ? `dashboard-calendar-day--${dayType}` : "",
						isToday ? "dashboard-calendar-day--today" : ""
					]
						.filter(Boolean)
						.join(" "),
					attr: {
						type: "button",
						role: "gridcell",
						"aria-label": ariaParts.join(", ")
					}
				});
				btn.createEl("span", { cls: "dashboard-calendar-day-num", text: String(dayNum) });
				if (hasEntry && dayType) {
					const iconEl = btn.createEl("span", {
						cls: "dashboard-calendar-day-type-icon",
						attr: { "aria-hidden": "true", title: dayTypeCalendarLabel(dayType) }
					});
					setIcon(iconEl, DAY_TYPE_CALENDAR_ICON[dayType]);
				}

				btn.addEventListener("click", () => {
					void this.plugin.openDayPlan(dateStr);
				});
			}
		}
	}
}
