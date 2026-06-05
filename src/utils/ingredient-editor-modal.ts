import { Notice } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { IngredientFormModal } from "../widgets/IngredientsDatabase";
import {
	parseIngredientsCSV,
	formatIngredientsCSV,
	type Ingredient,
	formatIngredientServingsCSV,
	parseIngredientServingsCSV,
	type IngredientServingRow,
	migrateLegacyServings,
	getIngredientDisplayName,
	applyIngredientFormSave,
} from "@diet-tracker/core";

async function ensureDirectoryExists(plugin: DietTrackerPlugin, filePath: string) {
	const parts = filePath.split("/");
	parts.pop();
	if (parts.length === 0) return;

	let currentPath = "";
	for (const part of parts) {
		currentPath = currentPath ? `${currentPath}/${part}` : part;
		if (!plugin.app.vault.getAbstractFileByPath(currentPath)) {
			await plugin.app.vault.createFolder(currentPath);
		}
	}
}

async function writeVaultText(plugin: DietTrackerPlugin, path: string, content: string) {
	const file = plugin.app.vault.getAbstractFileByPath(path);
	if (file) {
		await plugin.app.vault.modify(file as any, content);
		return;
	}
	await ensureDirectoryExists(plugin, path);
	await plugin.app.vault.create(path, content);
}

async function loadIngredientData(plugin: DietTrackerPlugin): Promise<{
	ingredients: Ingredient[];
	servings: IngredientServingRow[];
}> {
	let ingredients: Ingredient[] = [];
	let servings: IngredientServingRow[] = [];

	const ingredientsPath = plugin.settings.ingredientsFilePath;
	const servingsPath = plugin.settings.ingredientServingsFilePath;

	const ingredientsFile = plugin.app.vault.getAbstractFileByPath(ingredientsPath);
	if (ingredientsFile) {
		ingredients = parseIngredientsCSV(await plugin.app.vault.cachedRead(ingredientsFile as any));
	}

	const servingsFile = plugin.app.vault.getAbstractFileByPath(servingsPath);
	if (servingsFile) {
		servings = parseIngredientServingsCSV(await plugin.app.vault.cachedRead(servingsFile as any));
	}

	const migrated = migrateLegacyServings(ingredients, servings);
	return { ingredients, servings: migrated.rows };
}

/** Open edit modal for an ingredient id; saves to vault CSV on submit. Returns false if not found. */
export async function openIngredientEditModal(
	plugin: DietTrackerPlugin,
	ingredientId: string,
	onSaved?: () => void | Promise<void>
): Promise<boolean> {
	const { ingredients, servings } = await loadIngredientData(plugin);
	const ingredient = ingredients.find(i => i.ingredient === ingredientId);
	if (!ingredient) {
		new Notice(`Ingredient not found: ${ingredientId.replace(/_/g, " ")}`);
		return false;
	}

	const modal = new IngredientFormModal(
		plugin.app,
		"edit",
		ingredient,
		undefined,
		async payload => {
			const index = ingredients.findIndex(i => i.ingredient === payload.ingredient.ingredient);
			if (index === -1) return;

			const applied = applyIngredientFormSave(ingredients, servings, "edit", payload);
			const nextIngredients = applied.ingredients.sort((a, b) =>
				getIngredientDisplayName(a).localeCompare(getIngredientDisplayName(b))
			);

			await writeVaultText(
				plugin,
				plugin.settings.ingredientsFilePath,
				formatIngredientsCSV(nextIngredients)
			);
			if (applied.shouldSaveServings) {
				await writeVaultText(
					plugin,
					plugin.settings.ingredientServingsFilePath,
					formatIngredientServingsCSV(applied.servings)
				);
			}

			new Notice(`Updated ${getIngredientDisplayName(payload.ingredient)}`);
			await onSaved?.();
		}
	);
	modal.open();
	return true;
}
