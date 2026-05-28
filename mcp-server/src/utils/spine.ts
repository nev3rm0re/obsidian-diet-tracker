export type SpineTimeRule =
	| { type: "offset_minutes"; minutes: number }
	| { type: "hours_after_previous"; hours: number }
	| { type: "fixed"; time: string };

export type SpineContent =
	| { type: "template"; name: string }
	| { type: "meal"; name: string; parts: { ingredient: string; quantity: number; unit: string }[] };

export interface SpineItem {
	slotName: string;
	time: SpineTimeRule;
	content: SpineContent;
}

export interface DailySpineConfig {
	items: SpineItem[];
}

export const DEFAULT_DAILY_SPINE: DailySpineConfig = {
	items: [
		{
			slotName: "Morning shake",
			time: { type: "offset_minutes", minutes: 30 },
			content: {
				type: "meal",
				name: "Whey shake",
				parts: [
					{ ingredient: "whey", quantity: 1, unit: "scoop" },
					{ ingredient: "semidesnatada_milk_hacendado", quantity: 200, unit: "ml" }
				]
			}
		},
		{
			slotName: "Breakfast",
			time: { type: "hours_after_previous", hours: 3 },
			content: { type: "template", name: "breakfast" }
		},
		{
			slotName: "Evening shake",
			time: { type: "fixed", time: "22:00" },
			content: {
				type: "meal",
				name: "Casein shake",
				parts: [
					{ ingredient: "casein", quantity: 1, unit: "scoop" },
					{ ingredient: "semidesnatada_milk_hacendado", quantity: 200, unit: "ml" }
				]
			}
		}
	]
};

export function formatSpineTimeRule(rule: SpineTimeRule): string {
	switch (rule.type) {
		case "offset_minutes":
			return `+${rule.minutes}m from anchor`;
		case "hours_after_previous":
			return `+${rule.hours}h after previous`;
		case "fixed":
			return rule.time;
	}
}

export function formatSpineContentSummary(content: SpineContent): string {
	if (content.type === "template") {
		return `template:${content.name}`;
	}
	return `meal:${content.name}`;
}

export function spineBreakfastTemplate(spine: DailySpineConfig): string | null {
	const breakfast = spine.items.find(
		item => item.content.type === "template" && item.slotName.toLowerCase().includes("breakfast")
	);
	if (breakfast?.content.type === "template") {
		return breakfast.content.name;
	}
	const anyTemplate = spine.items.find(item => item.content.type === "template");
	return anyTemplate?.content.type === "template" ? anyTemplate.content.name : null;
}

export interface SpineStatus {
	configuredSlots: string[];
	presentInPlan: string[];
	missingFromPlan: string[];
}

export function computeSpineStatus(
	spine: DailySpineConfig,
	plannedSlotNames: string[]
): SpineStatus {
	const normalize = (name: string) => name.toLowerCase().trim();
	const configuredSlots = spine.items.map(item => item.slotName);
	const plannedNormalized = new Set(plannedSlotNames.map(normalize));

	const presentInPlan = configuredSlots.filter(name => plannedNormalized.has(normalize(name)));
	const missingFromPlan = configuredSlots.filter(name => !plannedNormalized.has(normalize(name)));

	return { configuredSlots, presentInPlan, missingFromPlan };
}
