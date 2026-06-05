import type { Ingredient } from "./ingredients-csv";
import type { InventoryItem } from "./inventory-csv";
import type { InventoryLot, LotState } from "./inventory-lots-csv";
import { generateLotId } from "./inventory-lots-csv";

export interface MigrationSuggestion {
	legacyItem: InventoryItem;
	suggestedIngredientId: string | null;
	score: number;
	lot: InventoryLot;
}

function normalizeToken(s: string): string {
	return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function tokenize(s: string): Set<string> {
	return new Set(normalizeToken(s).split(/\s+/).filter(t => t.length > 1));
}

function scoreMatch(label: string, ingredientId: string, ingredientNotes: string): number {
	const labelTokens = tokenize(label);
	const idTokens = tokenize(ingredientId.replace(/_/g, " "));
	const notesTokens = tokenize(ingredientNotes);

	let score = 0;
	for (const token of labelTokens) {
		if (idTokens.has(token)) score += 3;
		if (notesTokens.has(token)) score += 1;
		for (const idToken of idTokens) {
			if (idToken.includes(token) || token.includes(idToken)) score += 1;
		}
	}

	const labelNorm = normalizeToken(label);
	const idNorm = normalizeToken(ingredientId.replace(/_/g, " "));
	if (labelNorm.includes(idNorm) || idNorm.includes(labelNorm)) score += 5;

	return score;
}

function inferState(notes: string, quantity: number | null): LotState {
	const n = notes.toLowerCase();
	if (n.includes("leftover") || n.includes("yesterday")) return "leftover";
	if (n.includes("opened") || n.includes("open") || n.includes("half used") || n.includes("~half")) return "open";
	if (quantity !== null && quantity < 1 && quantity > 0) return "open";
	return "closed";
}

export function suggestIngredientId(
	label: string,
	ingredients: Ingredient[]
): { ingredientId: string | null; score: number } {
	let bestId: string | null = null;
	let bestScore = 0;

	for (const ing of ingredients) {
		const score = scoreMatch(label, ing.ingredient, ing.notes);
		if (score > bestScore) {
			bestScore = score;
			bestId = ing.ingredient;
		}
	}

	return { ingredientId: bestScore >= 2 ? bestId : null, score: bestScore };
}

export function migrateInventoryItemToLot(
	item: InventoryItem,
	ingredients: Ingredient[],
	overrideIngredientId?: string
): MigrationSuggestion {
	const { ingredientId, score } = overrideIngredientId
		? { ingredientId: overrideIngredientId, score: 999 }
		: suggestIngredientId(item.item, ingredients);

	const state = inferState(item.notes, item.quantity);

	const lot: InventoryLot = {
		id: generateLotId(),
		ingredient_id: ingredientId || "",
		label: item.item,
		state,
		quantity: item.quantity,
		unit: item.unit,
		expiry_date: "",
		opened_date: "",
		days_after_open: null,
		notes: item.notes,
		pack_size: null,
		skip_use_first: false,
		remind_on: "",
	};

	return {
		legacyItem: item,
		suggestedIngredientId: ingredientId,
		score,
		lot
	};
}

export function migrateInventoryToLots(
	items: InventoryItem[],
	ingredients: Ingredient[]
): MigrationSuggestion[] {
	return items.map(item => migrateInventoryItemToLot(item, ingredients));
}
