import { toLocalDateString } from "./diet-day";
import { dateFromDateString } from "./day-plan-vault";

/** Monday (local) of the ISO week containing `date`. */
export function mondayOfWeekContaining(date: Date): Date {
	const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
	const weekday = d.getDay() === 0 ? 7 : d.getDay();
	d.setDate(d.getDate() - (weekday - 1));
	return d;
}

/** Mon–Sun ISO week containing `dateStr`. */
export function isoWeekRangeContaining(dateStr: string): { start: string; end: string } {
	const monday = mondayOfWeekContaining(dateFromDateString(dateStr));
	const sunday = new Date(monday);
	sunday.setDate(monday.getDate() + 6);
	return { start: toLocalDateString(monday), end: toLocalDateString(sunday) };
}

/** Shift an ISO week range by `weeks` (−1 = previous week). Uses Monday of the range start. */
export function shiftIsoWeekRange(start: string, weeks: number): { start: string; end: string } {
	const monday = mondayOfWeekContaining(dateFromDateString(start));
	monday.setDate(monday.getDate() + weeks * 7);
	const sunday = new Date(monday);
	sunday.setDate(monday.getDate() + 6);
	return { start: toLocalDateString(monday), end: toLocalDateString(sunday) };
}

/** Previous complete ISO week (Mon–Sun) before the week containing `reference`. */
export function previousIsoWeekRange(reference: Date = new Date()): { start: string; end: string } {
	const thisMonday = mondayOfWeekContaining(reference);
	const prevMonday = new Date(thisMonday);
	prevMonday.setDate(thisMonday.getDate() - 7);
	const prevSunday = new Date(thisMonday);
	prevSunday.setDate(thisMonday.getDate() - 1);
	return {
		start: toLocalDateString(prevMonday),
		end: toLocalDateString(prevSunday),
	};
}

/** Last N calendar days ending on `endDate` (inclusive). */
export function lastNDaysRange(endDate: string, days: number): { start: string; end: string } {
	const end = dateFromDateString(endDate);
	const start = new Date(end);
	start.setDate(start.getDate() - (days - 1));
	return { start: toLocalDateString(start), end: endDate };
}
