/**
 * Rewrite legacy part units in vault day plans + meal templates.
 * Also converts legacy slots.meals → entries via migrateDayPlan.
 * Usage: yarn migrate:vault-units [dietDir]
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
import { parseIngredientServingsCSV } from "@diet-tracker/core";
import { migrateLegacyPartUnit } from "@diet-tracker/core";
import type { DayPlan, MealPart, MealTemplatesData } from "@diet-tracker/core";
import { formatDayPlan, formatMealTemplates } from "@diet-tracker/core";
import { migrateDayPlan } from "@diet-tracker/core";

const dietDir = process.argv[2] ?? join(process.env.HOME ?? "", "Obsidian/Persona/Diet");
const servingsPath = join(dietDir, "ingredient-servings.csv");
const daysDir = join(dietDir, "days");
const templatesPath = join(dietDir, "meal-templates.json");

const servingRows = parseIngredientServingsCSV(readFileSync(servingsPath, "utf8"));

function applyServingMigration(plan: DayPlan): DayPlan {
	return {
		...plan,
		slots: plan.slots.map(slot => ({
			...slot,
			entries: (slot.entries ?? []).map(entry => ({
				...entry,
				parts: entry.parts.map(p => migrateLegacyPartUnit(p, servingRows)),
			})),
		})),
	};
}

function migrateDayFile(raw: string): { output: string; changed: boolean } {
	const parsed = JSON.parse(raw) as DayPlan;
	const migrated = applyServingMigration(migrateDayPlan(parsed));
	const output = formatDayPlan(migrated) + "\n";
	return { output, changed: output !== raw && output !== raw.trimEnd() + "\n" ? true : output.trim() !== raw.trim() };
}

function logUnitDiffs(before: DayPlan, after: DayPlan) {
	for (const slot of after.slots) {
		for (const entry of slot.entries ?? []) {
			for (const part of entry.parts) {
				const legacy = findPart(before, part.ingredient, entry.name);
				if (legacy && legacy.unit !== part.unit) {
					console.log(`  ${before.date} ${entry.name}: ${legacy.unit} → ${part.unit} (${part.ingredient})`);
				}
			}
		}
	}
}

function findPart(plan: DayPlan, ingredientId: string, entryName: string): MealPart | undefined {
	for (const slot of plan.slots) {
		const entries = slot.entries ?? (slot as { meals?: { name: string; parts: MealPart[] }[] }).meals ?? [];
		for (const entry of entries) {
			if (entry.name !== entryName) continue;
			const part = entry.parts.find(p => p.ingredient === ingredientId);
			if (part) return part;
		}
	}
	return undefined;
}

let total = 0;

for (const name of readdirSync(daysDir)) {
	if (!name.endsWith(".json")) continue;
	const filePath = join(daysDir, name);
	const raw = readFileSync(filePath, "utf8");
	const before = JSON.parse(raw) as DayPlan;
	const { output, changed } = migrateDayFile(raw);
	if (changed) {
		const after = JSON.parse(output) as DayPlan;
		logUnitDiffs(before, after);
		writeFileSync(filePath, output);
		console.log(`${name}: updated`);
		total++;
	}
}

if (statSync(templatesPath, { throwIfNoEntry: false })) {
	const raw = readFileSync(templatesPath, "utf8");
	const templates = JSON.parse(raw) as MealTemplatesData;
	let templateChanges = 0;
	for (const template of templates.templates) {
		for (let i = 0; i < template.parts.length; i++) {
			const part = template.parts[i];
			const next = migrateLegacyPartUnit(part, servingRows);
			if (next.unit !== part.unit) {
				console.log(`  template ${template.name}: ${part.unit} → ${next.unit}`);
				template.parts[i] = next;
				templateChanges++;
			}
		}
	}
	if (templateChanges > 0) {
		writeFileSync(templatesPath, formatMealTemplates(templates) + "\n");
		console.log(`meal-templates.json: ${templateChanges} part(s) updated`);
	}
}

console.log(`Done. ${total} day file(s) updated in ${dietDir}`);
