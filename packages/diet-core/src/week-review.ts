import { dateFromDateString } from "./day-plan-vault";
import { toLocalDateString } from "./diet-day";

export interface ISOWeek {
	isoYear: number;
	isoWeek: number;
}

/** ISO 8601 week-year and week number (Monday-based weeks). */
export function getISOWeekYearAndNumber(date: Date): ISOWeek {
	const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
	const day = d.getDay() === 0 ? 7 : d.getDay();
	d.setDate(d.getDate() + 4 - day);
	const isoYear = d.getFullYear();
	const yearStart = new Date(isoYear, 0, 1);
	const isoWeek = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
	return { isoYear, isoWeek };
}

export function isoWeekForDateString(dateStr: string): ISOWeek {
	return getISOWeekYearAndNumber(dateFromDateString(dateStr));
}

/** Monday (local) for a Mon–Sun calendar row; uses first in-month day in the row. */
export function mondayDateStringForCalendarRow(week: (string | null)[]): string | null {
	for (let i = 0; i < 7; i++) {
		if (week[i]) {
			const d = dateFromDateString(week[i]!);
			d.setDate(d.getDate() - i);
			return toLocalDateString(d);
		}
	}
	return null;
}

export function isoWeekForCalendarRow(week: (string | null)[]): ISOWeek | null {
	const mondayStr = mondayDateStringForCalendarRow(week);
	if (!mondayStr) return null;
	return isoWeekForDateString(mondayStr);
}

const FORMAT_TOKEN_RE = /\{(YYYY|WW|W)\}/g;

/**
 * Build review note basename from a format string.
 * Tokens: `{YYYY}` ISO week-year, `{WW}` week 01–53, `{W}` week without padding.
 */
export function formatWeekReviewBasename(
	format: string,
	isoYear: number,
	isoWeek: number
): string {
	return format.replace(FORMAT_TOKEN_RE, (_match, token: string) => {
		switch (token) {
			case "YYYY":
				return String(isoYear);
			case "WW":
				return String(isoWeek).padStart(2, "0");
			case "W":
				return String(isoWeek);
			default:
				return _match;
		}
	});
}

export function buildWeekReviewFilePath(
	folder: string,
	filenameFormat: string,
	isoYear: number,
	isoWeek: number
): string {
	const trimmedFolder = folder.replace(/\/+$/, "");
	const basename = formatWeekReviewBasename(filenameFormat, isoYear, isoWeek);
	return `${trimmedFolder}/${basename}`;
}
