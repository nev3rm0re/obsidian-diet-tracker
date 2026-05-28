import {
	createMealPart,
	createMealSlot,
	entryFromMealName,
	entryFromTemplate,
	type DayPlan,
	type MealSlot,
	type MealTemplate,
	type SlotEntry
} from "./meals-json";

export interface SpineMealPart {
	ingredient: string;
	quantity: number;
	unit: string;
}

export type SpineContent =
	| { type: "template"; name: string }
	| { type: "meal"; name: string; parts: SpineMealPart[] };

export type SpineTimeRule =
	| { type: "offset_minutes"; minutes: number }
	| { type: "hours_after_previous"; hours: number }
	| { type: "fixed"; time: string };

export interface SpineItem {
	slotName: string;
	time: SpineTimeRule;
	content: SpineContent;
}

export interface DailySpineConfig {
	items: SpineItem[];
}

export interface ApplyDailySpineOptions {
	plan: DayPlan;
	templates: MealTemplate[];
	spine: DailySpineConfig;
	viewedDate: string;
	anchor?: Date;
}

export interface ApplyDailySpineResult {
	updatedSlots: string[];
	errors: string[];
}

export function findTemplateByName(templates: MealTemplate[], name: string): MealTemplate | undefined {
	const normalized = name.toLowerCase().trim();
	return templates.find(t => t.name.toLowerCase().trim() === normalized);
}

function formatTimeHHMM(date: Date): string {
	return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function computeSlotTime(
	rule: SpineTimeRule,
	anchor: Date,
	viewedDate: string,
	previousTime: Date | null
): Date {
	if (rule.type === "offset_minutes") {
		return new Date(anchor.getTime() + rule.minutes * 60_000);
	}

	if (rule.type === "hours_after_previous") {
		if (!previousTime) {
			throw new Error("hours_after_previous requires a previous spine slot");
		}
		return new Date(previousTime.getTime() + rule.hours * 3_600_000);
	}

	const [hours, minutes] = rule.time.split(":").map(Number);
	const slotTime = new Date(viewedDate);
	slotTime.setHours(hours, minutes ?? 0, 0, 0);
	return slotTime;
}

function normalizeName(name: string): string {
	return name.toLowerCase().trim();
}

function findPlannedSlotByName(plan: DayPlan, slotName: string): MealSlot | undefined {
	const normalized = normalizeName(slotName);
	return plan.slots.find(
		slot => slot.status === "planned" && normalizeName(slot.name) === normalized
	);
}

function entryMatchesContent(entry: SlotEntry, content: SpineContent, template?: MealTemplate): boolean {
	if (content.type === "template" && template) {
		return entry.templateId === template.id || normalizeName(entry.name) === normalizeName(template.name);
	}
	if (content.type === "meal") {
		return entry.type === "meal" && normalizeName(entry.name) === normalizeName(content.name);
	}
	return false;
}

function resolveSpineEntry(content: SpineContent, templates: MealTemplate[]): { entry: SlotEntry; error?: string } {
	if (content.type === "template") {
		const template = findTemplateByName(templates, content.name);
		if (!template) {
			return { entry: entryFromMealName(content.name), error: `Template not found: "${content.name}"` };
		}
		return { entry: entryFromTemplate(template) };
	}

	return {
		entry: entryFromMealName(
			content.name,
			content.parts.map(part => createMealPart(part.ingredient, part.quantity, part.unit))
		)
	};
}

function compareSlotTimes(a: string | undefined, b: string | undefined): number {
	const parseTime = (value: string | undefined): number => {
		if (!value) return 9999;
		const cleaned = value.replace(/[^0-9:]/g, "");
		const match = cleaned.match(/^(\d{1,2}):?(\d{2})?$/);
		if (!match) return 9999;
		return parseInt(match[1], 10) * 60 + parseInt(match[2] || "0", 10);
	};
	return parseTime(a) - parseTime(b);
}

export function applyDailySpine(options: ApplyDailySpineOptions): ApplyDailySpineResult {
	const { plan, templates, spine, viewedDate } = options;
	const anchor = options.anchor ?? new Date();
	const result: ApplyDailySpineResult = { updatedSlots: [], errors: [] };

	if (!spine.items.length) {
		result.errors.push("Daily spine is not configured");
		return result;
	}

	let previousTime: Date | null = null;

	for (const item of spine.items) {
		let slotTime: Date;
		try {
			slotTime = computeSlotTime(item.time, anchor, viewedDate, previousTime);
		} catch (error) {
			result.errors.push(`${item.slotName}: ${error instanceof Error ? error.message : String(error)}`);
			continue;
		}

		previousTime = slotTime;
		const plannedTime = formatTimeHHMM(slotTime);

		let slot = findPlannedSlotByName(plan, item.slotName);
		if (!slot) {
			slot = createMealSlot(item.slotName, plannedTime);
			plan.slots.push(slot);
		} else {
			slot.plannedTime = plannedTime;
		}

		const template = item.content.type === "template"
			? findTemplateByName(templates, item.content.name)
			: undefined;
		const { entry, error } = resolveSpineEntry(item.content, templates);
		if (error) {
			result.errors.push(`${item.slotName}: ${error}`);
		}

		if (!slot.entries.some(existing => entryMatchesContent(existing, item.content, template))) {
			slot.entries.push(entry);
		}

		result.updatedSlots.push(item.slotName);
	}

	plan.slots.sort((a, b) => {
		if (a.status !== b.status) {
			return a.status === "planned" ? -1 : 1;
		}
		return compareSlotTimes(a.plannedTime, b.plannedTime);
	});

	return result;
}
