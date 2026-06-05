import { toLocalDateString } from "./diet-day";
import type { DayType } from "./meals-json";

/** Lucide icons for dashboard calendar day-type markers. */
export const DAY_TYPE_CALENDAR_ICON: Record<DayType, string> = {
	rest: "bed",
	training: "dumbbell"
};

export function dayTypeCalendarLabel(dayType: DayType): string {
	return dayType === "training" ? "Training day" : "Rest day";
}

const DAY_PLAN_FILENAME_RE = /^(\d{4}-\d{2}-\d{2})\.json$/;

export function getDayPlanFilePath(mealsBasePath: string, dateStr: string): string {
	return `${mealsBasePath}/${dateStr}.json`;
}

export function parseDayPlanDateFromPath(filePath: string, mealsBasePath: string): string | null {
	const prefix = `${mealsBasePath}/`;
	if (!filePath.startsWith(prefix)) return null;
	const filename = filePath.slice(prefix.length);
	const match = filename.match(DAY_PLAN_FILENAME_RE);
	return match ? match[1] : null;
}

/** Collect YYYY-MM-DD keys for day plans in a calendar month from vault file paths. */
export function dayPlanDatesInMonth(
	filePaths: string[],
	mealsBasePath: string,
	year: number,
	monthIndex: number
): Set<string> {
	const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
	const dates = new Set<string>();
	for (const path of filePaths) {
		const dateStr = parseDayPlanDateFromPath(path, mealsBasePath);
		if (dateStr?.startsWith(monthPrefix)) dates.add(dateStr);
	}
	return dates;
}

export function dateFromDateString(dateStr: string): Date {
	const [y, m, d] = dateStr.split("-").map(Number);
	return new Date(y, m - 1, d);
}

export function monthYearLabel(year: number, monthIndex: number): string {
	return new Date(year, monthIndex, 1).toLocaleDateString(undefined, {
		month: "long",
		year: "numeric"
	});
}

export function isDateInMonth(dateStr: string, year: number, monthIndex: number): boolean {
	const [y, m] = dateStr.split("-").map(Number);
	return y === year && m === monthIndex + 1;
}

export function calendarMonthGrid(year: number, monthIndex: number): (string | null)[][] {
	const first = new Date(year, monthIndex, 1);
	const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
	const startOffset = (first.getDay() + 6) % 7;

	const cells: (string | null)[] = [];
	for (let i = 0; i < startOffset; i++) cells.push(null);
	for (let day = 1; day <= daysInMonth; day++) {
		const d = new Date(year, monthIndex, day);
		cells.push(toLocalDateString(d));
	}
	while (cells.length % 7 !== 0) cells.push(null);

	const weeks: (string | null)[][] = [];
	for (let i = 0; i < cells.length; i += 7) {
		weeks.push(cells.slice(i, i + 7));
	}
	return weeks;
}
