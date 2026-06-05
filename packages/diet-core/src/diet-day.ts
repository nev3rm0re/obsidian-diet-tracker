/** Local calendar date as YYYY-MM-DD (not UTC). */
export function toLocalDateString(date: Date): string {
	const y = date.getFullYear();
	const m = String(date.getMonth() + 1).padStart(2, "0");
	const d = String(date.getDate()).padStart(2, "0");
	return `${y}-${m}-${d}`;
}

export function parseTimeToMinutesHHMM(time: string): number | null {
	const match = time.trim().match(/^(\d{1,2}):(\d{2})$/);
	if (!match) return null;
	const hours = parseInt(match[1], 10);
	const minutes = parseInt(match[2], 10);
	if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
	return hours * 60 + minutes;
}

/** Minutes after midnight when the diet day rolls to the calendar date. null = midnight (no rollover). */
export function getDayRolloverMinutes(rolloverTime: string | undefined): number | null {
	const trimmed = rolloverTime?.trim();
	if (!trimmed) return null;
	const minutes = parseTimeToMinutesHHMM(trimmed);
	if (minutes === null || minutes === 0) return null;
	return minutes;
}

/** Diet day date: before rollover time, still counts as previous calendar day. */
export function getEffectiveDietDate(now: Date, rolloverMinutes: number | null): Date {
	const dietDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	if (rolloverMinutes === null) return dietDay;

	const nowMinutes = now.getHours() * 60 + now.getMinutes();
	if (nowMinutes < rolloverMinutes) {
		dietDay.setDate(dietDay.getDate() - 1);
	}
	return dietDay;
}

export function isSameLocalCalendarDay(a: Date, b: Date): boolean {
	return toLocalDateString(a) === toLocalDateString(b);
}

/** Viewing calendar "today" during the post-midnight window before rollover. */
export function shouldOfferPreviousDietDay(
	viewed: Date,
	now: Date,
	rolloverMinutes: number | null
): boolean {
	if (rolloverMinutes === null) return false;
	if (!isSameLocalCalendarDay(viewed, now)) return false;
	const nowMinutes = now.getHours() * 60 + now.getMinutes();
	return nowMinutes < rolloverMinutes;
}

export function formatRolloverTimeLabel(rolloverTime: string): string {
	const minutes = parseTimeToMinutesHHMM(rolloverTime);
	if (minutes === null) return rolloverTime;
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

const MINUTES_PER_DAY = 24 * 60;

/** Parse HH:MM from a logged-at string (may include legacy suffixes). */
export function parseLoggedTimeToMinutes(loggedAt: string | undefined): number | null {
	if (!loggedAt?.trim()) return null;
	const cleaned = loggedAt.replace(/[^0-9:]/g, "");
	const match = cleaned.match(/^(\d{1,2}):(\d{2})/);
	if (!match) return null;
	const hours = parseInt(match[1], 10);
	const minutes = parseInt(match[2], 10);
	if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
	return hours * 60 + minutes;
}

/** After midnight but still on this diet day (before rollover). */
export function isAfterMidnightOnDietDay(
	loggedAt: string | undefined,
	rolloverMinutes: number | null
): boolean {
	if (rolloverMinutes === null) return false;
	const minutes = parseLoggedTimeToMinutes(loggedAt);
	if (minutes === null) return false;
	return minutes < rolloverMinutes;
}

/** Sort key: evening first, then post-midnight (+1) entries at the bottom. */
export function sortKeyForLoggedTimeOnDietDay(
	loggedAt: string | undefined,
	rolloverMinutes: number | null
): number {
	const minutes = parseLoggedTimeToMinutes(loggedAt);
	if (minutes === null) return MINUTES_PER_DAY * 2;
	if (rolloverMinutes !== null && minutes < rolloverMinutes) {
		return MINUTES_PER_DAY + minutes;
	}
	return minutes;
}

export function compareLoggedTimesOnDietDay(
	a: string | undefined,
	b: string | undefined,
	rolloverMinutes: number | null
): number {
	return (
		sortKeyForLoggedTimeOnDietDay(a, rolloverMinutes) -
		sortKeyForLoggedTimeOnDietDay(b, rolloverMinutes)
	);
}

/** Display e.g. `00:41 +1` for post-midnight logs on a rolled-over diet day. */
export function formatLoggedTimeOnDietDay(
	loggedAt: string | undefined,
	rolloverMinutes: number | null
): string {
	if (!loggedAt?.trim()) return "?";
	const minutes = parseLoggedTimeToMinutes(loggedAt);
	if (minutes === null) return loggedAt.trim();
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	const base = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
	if (rolloverMinutes !== null && minutes < rolloverMinutes) {
		return `${base} +1`;
	}
	return base;
}

/** Map log time onto diet-day timeline for merge-window comparisons. */
export function dietDayTimelineMinutes(
	minutes: number,
	rolloverMinutes: number | null
): number {
	if (rolloverMinutes !== null && minutes < rolloverMinutes) {
		return MINUTES_PER_DAY + minutes;
	}
	return minutes;
}
