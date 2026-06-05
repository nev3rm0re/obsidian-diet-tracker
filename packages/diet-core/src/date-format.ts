const ORDINALS = ["th", "st", "nd", "rd"];

function ordinal(n: number): string {
	const v = n % 100;
	const suffix = ORDINALS[(v - 20) % 10] || ORDINALS[v] || ORDINALS[0];
	return `${n}${suffix}`;
}

const MONTHS = [
	"January", "February", "March", "April", "May", "June",
	"July", "August", "September", "October", "November", "December",
];

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** e.g. "May 25th 2026, Sunday" */
export function formatHumanDate(dateStr: string): string {
	const d = new Date(dateStr + "T12:00:00");
	if (isNaN(d.getTime())) return dateStr;
	const month = MONTHS[d.getMonth()];
	const day = ordinal(d.getDate());
	const year = d.getFullYear();
	const weekday = WEEKDAYS[d.getDay()];
	return `${month} ${day} ${year}, ${weekday}`;
}
