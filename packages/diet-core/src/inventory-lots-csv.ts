export type LotState = "closed" | "open" | "leftover";
export type UrgencyTier = "expired" | "critical" | "soon" | "ok" | "unknown";

export interface InventoryLot {
	id: string;
	ingredient_id: string;
	label: string;
	state: LotState;
	quantity: number | null;
	unit: string;
	expiry_date: string;
	opened_date: string;
	days_after_open: number | null;
	pack_size: number | null;
	skip_use_first: boolean;
	notes: string;
	/** YYYY-MM-DD optional reminder for fractional/open lots */
	remind_on: string;
}

export interface LotUrgency {
	daysLeft: number | null;
	tier: UrgencyTier;
	useBy: string | null;
}

function parseCSVLine(line: string): string[] {
	const result: string[] = [];
	let current = "";
	let inQuotes = false;

	for (let i = 0; i < line.length; i++) {
		const char = line[i];
		if (char === '"') {
			if (inQuotes && line[i + 1] === '"') {
				current += '"';
				i++;
			} else {
				inQuotes = !inQuotes;
			}
		} else if (char === "," && !inQuotes) {
			result.push(current.trim());
			current = "";
		} else {
			current += char;
		}
	}
	result.push(current.trim());
	return result;
}

function parseNum(val: string | undefined): number | null {
	if (!val || val.trim() === "") return null;
	const num = parseFloat(val);
	return isNaN(num) ? null : num;
}

function parseIntOrNull(val: string | undefined): number | null {
	if (!val || val.trim() === "") return null;
	const num = parseInt(val, 10);
	return isNaN(num) ? null : num;
}

function parseBool(val: string | undefined): boolean {
	if (!val || !val.trim()) return false;
	const v = val.trim().toLowerCase();
	return v === "true" || v === "1" || v === "yes";
}

export function parseInventoryLotsCSV(content: string): InventoryLot[] {
	const lines = content.trim().split("\n").filter(line => line.trim() && !line.startsWith("#"));
	if (lines.length <= 1) return [];

	const lots: InventoryLot[] = [];

	for (let i = 1; i < lines.length; i++) {
		const parts = parseCSVLine(lines[i]);
		if (parts.length < 1 || !parts[0]) continue;

		const state = (parts[3] || "closed") as LotState;
		const validState = ["closed", "open", "leftover"].includes(state) ? state : "closed";

		const hasSkipUseFirst = parts.length >= 12;
		const hasPackSize = parts.length >= 11;

		const notes = hasSkipUseFirst ? (parts[11] || "") : hasPackSize ? (parts[10] || "") : (parts[9] || "");
		const remindOn = parts.length >= 13 ? (parts[12] || "") : "";

		lots.push({
			id: parts[0] || "",
			ingredient_id: parts[1] || "",
			label: parts[2] || "",
			state: validState,
			quantity: parseNum(parts[4]),
			unit: parts[5] || "",
			expiry_date: parts[6] || "",
			opened_date: parts[7] || "",
			days_after_open: parseIntOrNull(parts[8]),
			pack_size: hasPackSize ? parseNum(parts[9]) : null,
			skip_use_first: hasSkipUseFirst ? parseBool(parts[10]) : false,
			notes,
			remind_on: remindOn,
		});
	}

	return lots;
}

export function formatInventoryLotsCSV(lots: InventoryLot[]): string {
	const header = "id,ingredient_id,label,state,quantity,unit,expiry_date,opened_date,days_after_open,pack_size,skip_use_first,notes,remind_on";
	const rows = lots.map(lot => {
		const notes = lot.notes.includes(",") || lot.notes.includes('"') || lot.notes.includes("\n")
			? `"${lot.notes.replace(/"/g, '""')}"`
			: lot.notes;
		const label = lot.label.includes(",") || lot.label.includes('"')
			? `"${lot.label.replace(/"/g, '""')}"`
			: lot.label;

		return [
			lot.id,
			lot.ingredient_id,
			label,
			lot.state,
			lot.quantity ?? "",
			lot.unit,
			lot.expiry_date,
			lot.opened_date,
			lot.days_after_open ?? "",
			lot.pack_size ?? "",
			lot.skip_use_first ? "true" : "",
			notes,
			lot.remind_on ?? "",
		].join(",");
	});

	return [header, ...rows].join("\n");
}

export function formatLotQuantity(value: number | null, decimals = 2): string {
	if (value === null) return "—";
	if (Number.isInteger(value)) return String(value);
	return value.toFixed(decimals);
}

export function isLotOpen(lot: InventoryLot): boolean {
	const qty = lot.quantity ?? 0;
	if (qty <= 0) return false;
	if (!Number.isInteger(qty)) return true;
	return qty < 1;
}

export function formatLotRemaining(lot: InventoryLot): string {
	const qty = formatLotQuantity(lot.quantity);
	const unit = lot.unit ? ` ${lot.unit}` : "";
	if (lot.pack_size != null && (lot.state === "open" || lot.state === "leftover")) {
		return `${qty}${unit.trim()} left of ${formatLotQuantity(lot.pack_size)}${unit}`.replace(/\s+/g, " ").trim();
	}
	return `${qty}${unit}`.trim();
}

const COUNT_UNITS = ["can", "unit", "bottle", "pack", "large", "medium", "egg"];

/** Whether logging a meal should deduct from this lot (open packs yes; single closed cans no; multi-packs yes). */
export function shouldDeductOnLog(lot: InventoryLot): boolean {
	if (lot.state === "open" || lot.state === "leftover") return true;

	const qty = lot.quantity ?? 0;
	if (qty <= 0) return false;

	const unit = lot.unit.toLowerCase().trim();
	if (unit === "g" || unit === "ml") return true;

	// Multi-item lots (e.g. 8 pouches) deduct even when closed.
	if (qty > 1) return true;

	const isCountUnit = COUNT_UNITS.some(c => unit.includes(c));
	if (lot.state === "closed" && isCountUnit) return false;

	return false;
}

export function generateLotId(): string {
	return `lot-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
}

export function computeUseBy(lot: InventoryLot, today: Date = new Date()): Date | null {
	const dates: Date[] = [];

	if (lot.expiry_date) {
		const expiry = parseDate(lot.expiry_date);
		if (expiry) dates.push(expiry);
	}

	if (lot.opened_date && lot.days_after_open !== null) {
		const opened = parseDate(lot.opened_date);
		if (opened) {
			const afterOpen = new Date(opened);
			afterOpen.setDate(afterOpen.getDate() + lot.days_after_open);
			dates.push(afterOpen);
		}
	}

	if (dates.length === 0) return null;
	return dates.reduce((earliest, d) => d < earliest ? d : earliest);
}

function parseDate(dateStr: string): Date | null {
	if (!dateStr) return null;
	const d = new Date(dateStr + "T00:00:00");
	return isNaN(d.getTime()) ? null : d;
}

function startOfDay(date: Date): Date {
	const d = new Date(date);
	d.setHours(0, 0, 0, 0);
	return d;
}

export function computeUrgency(
	lot: InventoryLot,
	today: Date = new Date(),
	criticalDays: number = 1,
	soonDays: number = 3
): LotUrgency {
	const useByDate = computeUseBy(lot, today);

	if (!useByDate) {
		return { daysLeft: null, tier: "unknown", useBy: null };
	}

	const todayStart = startOfDay(today);
	const useByStart = startOfDay(useByDate);
	const msPerDay = 24 * 60 * 60 * 1000;
	const daysLeft = Math.ceil((useByStart.getTime() - todayStart.getTime()) / msPerDay);
	const useBy = useByDate.toISOString().split("T")[0];

	if (daysLeft < 0) return { daysLeft, tier: "expired", useBy };
	if (daysLeft <= criticalDays) return { daysLeft, tier: "critical", useBy };
	if (daysLeft <= soonDays) return { daysLeft, tier: "soon", useBy };
	return { daysLeft, tier: "ok", useBy };
}

export function findLotsForIngredient(lots: InventoryLot[], ingredientId: string): InventoryLot[] {
	return lots.filter(l => l.ingredient_id === ingredientId && (l.quantity ?? 0) > 0);
}

/** Sum in-stock lots by unit, e.g. "2 can · 300 g" or "—" when empty. */
export function formatIngredientStockSummary(lots: InventoryLot[], ingredientId: string): string {
	const ingredientLots = findLotsForIngredient(lots, ingredientId);
	if (ingredientLots.length === 0) return "—";

	const byUnit = new Map<string, number>();
	for (const lot of ingredientLots) {
		const unit = lot.unit.trim() || "unit";
		byUnit.set(unit, (byUnit.get(unit) ?? 0) + (lot.quantity ?? 0));
	}

	return [...byUnit.entries()]
		.map(([unit, qty]) => `${formatLotQuantity(qty)} ${unit}`.trim())
		.join(" · ");
}

export function statePriority(state: LotState): number {
	switch (state) {
		case "leftover": return 0;
		case "open": return 1;
		case "closed": return 2;
		default: return 3;
	}
}

export function sortLotsByFEFO(lots: InventoryLot[], _today: Date = new Date()): InventoryLot[] {
	return [...lots].sort((a, b) => {
		const openA = isLotOpen(a) ? 0 : 1;
		const openB = isLotOpen(b) ? 0 : 1;
		if (openA !== openB) return openA - openB;
		return (a.quantity ?? 0) - (b.quantity ?? 0);
	});
}

export function getExpiringLots(
	lots: InventoryLot[],
	limit: number = 5,
	today: Date = new Date(),
	maxDays: number = 3,
	skipIngredientIds?: ReadonlySet<string>
): Array<InventoryLot & { urgency: LotUrgency }> {
	return lots
		.filter(l => (l.quantity ?? 0) > 0)
		.filter(l => !l.skip_use_first)
		.filter(l => !skipIngredientIds?.has(l.ingredient_id))
		.map(lot => {
			let urgency = computeUrgency(lot, today);
			if (urgency.tier === "unknown" && (lot.state === "open" || lot.state === "leftover")) {
				urgency = { daysLeft: null, tier: "soon", useBy: null };
			}
			return { lot, urgency };
		})
		.filter(({ urgency }) => urgency.tier === "expired" || urgency.tier === "critical" || urgency.tier === "soon")
		.filter(({ urgency }) => urgency.daysLeft === null || urgency.daysLeft <= maxDays)
		.sort((a, b) => {
			const tierOrder: Record<UrgencyTier, number> = { expired: 0, critical: 1, soon: 2, ok: 3, unknown: 4 };
			const tierDiff = tierOrder[a.urgency.tier] - tierOrder[b.urgency.tier];
			if (tierDiff !== 0) return tierDiff;
			const stateDiff = statePriority(a.lot.state) - statePriority(b.lot.state);
			if (stateDiff !== 0) return stateDiff;
			return (a.urgency.daysLeft ?? 999) - (b.urgency.daysLeft ?? 999);
		})
		.slice(0, limit)
		.map(({ lot, urgency }) => ({ ...lot, urgency }));
}
