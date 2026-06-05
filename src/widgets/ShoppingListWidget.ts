import { Modal, Notice } from "obsidian";
import type DietTrackerPlugin from "../../main";
import {
	parseIngredientsCSV, type Ingredient } from "@diet-tracker/core";
import {
	parseIngredientServingsCSV,
	type IngredientServingRow,
} from "@diet-tracker/core";
import { migrateLegacyServings } from "@diet-tracker/core";
import {
	getAvailableServings,
	getDefaultPartUnit,
} from "@diet-tracker/core";
import { getIngredientDisplayName } from "@diet-tracker/core";
import type { ShoppingListItem } from "@diet-tracker/core";
import {
	formatRestockWhen,
	sortRestockNewestFirst,
	type RestockEntry,
	restockFromShoppingItem,
} from "@diet-tracker/core";
import {
	generateShoppingId,
	mergeShoppingListItem,
	buildShoppingListFromPlans,
	mergeShoppingListItems,
	parseDayPlan,
	type DayPlan,
	toLocalDateString,
} from "@diet-tracker/core";
import {
	loadShoppingListFromVault,
	saveShoppingListToVault,
	loadRestockLogFromVault,
	saveRestockLogToVault,
} from "../utils/shopping-vault";
import {
	saveInventoryLotsToVault,
	loadInventoryLotsFromVault,
	updateInventoryLotById,
} from "../utils/inventory-vault";
import { mountDeleteButton, mountIconButton } from "../ui/diet-actions";

class RestockEditModal extends Modal {
	constructor(
		app: any,
		private entry: RestockEntry,
		private ingredients: Ingredient[],
		private ingredientServings: IngredientServingRow[],
		private onSave: (updated: RestockEntry) => Promise<void>
	) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("restock-edit-modal");

		contentEl.createEl("h2", { text: "Edit restock entry" });

		const form = contentEl.createEl("div", { cls: "restock-edit-form" });

		const ing = this.ingredients.find(i => i.ingredient === this.entry.ingredient_id);
		form.createEl("p", {
			cls: "restock-edit-ingredient",
			text: ing ? getIngredientDisplayName(ing) : this.entry.ingredient_id,
		});

		const qtyGroup = form.createEl("div", { cls: "input-group" });
		qtyGroup.createEl("label", { text: "Quantity" });
		const qtyInput = qtyGroup.createEl("input", { type: "number" }) as HTMLInputElement;
		qtyInput.step = "0.1";
		qtyInput.min = "0";
		qtyInput.value = String(this.entry.quantity);

		const unitGroup = form.createEl("div", { cls: "input-group" });
		unitGroup.createEl("label", { text: "Unit" });
		const unitSelect = unitGroup.createEl("select", { cls: "part-unit-select" }) as HTMLSelectElement;
		if (ing) {
			const servings = getAvailableServings(ing, this.ingredientServings);
			for (const serving of servings) {
				const opt = unitSelect.createEl("option", { value: serving.id, text: serving.label });
				if (serving.id === this.entry.unit) opt.selected = true;
			}
			if (this.entry.unit && !servings.some(s => s.id === this.entry.unit)) {
				const legacy = unitSelect.createEl("option", {
					value: this.entry.unit,
					text: this.entry.unit,
				});
				legacy.selected = true;
			}
		} else {
			unitSelect.createEl("option", { value: this.entry.unit, text: this.entry.unit });
		}

		const whenGroup = form.createEl("div", { cls: "input-group" });
		whenGroup.createEl("label", { text: "Restocked at" });
		const whenInput = whenGroup.createEl("input", { type: "datetime-local" }) as HTMLInputElement;
		whenInput.value = this.entry.restocked_at.slice(0, 16).replace("T", "T");

		const notesGroup = form.createEl("div", { cls: "input-group full-width" });
		notesGroup.createEl("label", { text: "Notes" });
		const notesInput = notesGroup.createEl("textarea") as HTMLTextAreaElement;
		notesInput.value = this.entry.notes;
		notesInput.rows = 2;

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
		actions.createEl("button", { cls: "mod-cta", text: "Save" }).addEventListener("click", async () => {
			const quantity = parseFloat(qtyInput.value);
			if (isNaN(quantity) || quantity <= 0) {
				new Notice("Quantity must be greater than zero");
				return;
			}

			let restockedAt = this.entry.restocked_at;
			if (whenInput.value) {
				const parsed = whenInput.value;
				restockedAt = parsed.length === 16 ? `${parsed}:00` : parsed;
			}

			await this.onSave({
				...this.entry,
				quantity,
				unit: unitSelect.value,
				restocked_at: restockedAt,
				notes: notesInput.value.trim(),
			});
			this.close();
		});
	}

	onClose() {
		this.contentEl.empty();
	}
}

export class ShoppingListWidget {
	private widgetEl: HTMLElement | null = null;
	private shoppingBody: HTMLElement | null = null;
	private restockBody: HTMLElement | null = null;
	private searchInput: HTMLInputElement | null = null;
	private shoppingItems: ShoppingListItem[] = [];
	private restockEntries: RestockEntry[] = [];
	private ingredients: Ingredient[] = [];
	private ingredientServings: IngredientServingRow[] = [];

	constructor(
		private container: HTMLElement,
		private plugin: DietTrackerPlugin
	) {}

	async render() {
		this.widgetEl = this.container.createEl("div", { cls: "shopping-list-widget" });
		await this.loadData();
		this.renderToolbar();
		this.renderShoppingSection();
		this.renderRestockSection();
	}

	destroy() {
		if (this.widgetEl) {
			this.widgetEl.remove();
		}
	}

	async refresh() {
		await this.loadData();
		this.renderShoppingBody();
		this.renderRestockBody();
	}

	private async loadData() {
		await Promise.all([
			this.loadShopping(),
			this.loadRestock(),
			this.loadIngredients(),
			this.loadIngredientServings(),
		]);
	}

	private async loadShopping() {
		this.shoppingItems = await loadShoppingListFromVault(
			this.plugin.app,
			this.plugin.settings.shoppingListFilePath
		);
	}

	private async loadRestock() {
		this.restockEntries = await loadRestockLogFromVault(
			this.plugin.app,
			this.plugin.settings.restockLogFilePath
		);
	}

	private async loadIngredients() {
		try {
			const path = this.plugin.settings.ingredientsFilePath;
			const file = this.plugin.app.vault.getAbstractFileByPath(path);
			if (file) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.ingredients = parseIngredientsCSV(content);
			} else {
				this.ingredients = [];
			}
		} catch {
			this.ingredients = [];
		}
	}

	private async loadIngredientServings() {
		try {
			const path = this.plugin.settings.ingredientServingsFilePath;
			const file = this.plugin.app.vault.getAbstractFileByPath(path);
			const rows = file
				? parseIngredientServingsCSV(await this.plugin.app.vault.cachedRead(file as any))
				: [];
			this.ingredientServings = migrateLegacyServings(this.ingredients, rows).rows;
		} catch {
			this.ingredientServings = migrateLegacyServings(this.ingredients, []).rows;
		}
	}

	private renderToolbar() {
		if (!this.widgetEl) return;

		const toolbar = this.widgetEl.createEl("div", { cls: "shopping-toolbar" });
		const searchGroup = toolbar.createEl("div", { cls: "search-group" });
		this.searchInput = searchGroup.createEl("input", {
			type: "text",
			cls: "search-input",
			placeholder: "Search shopping list…",
		}) as HTMLInputElement;
		this.searchInput.addEventListener("input", () => {
			this.renderShoppingBody();
		});

		const refreshBtn = toolbar.createEl("button", { cls: "refresh-btn", text: "↻" });
		refreshBtn.addEventListener("click", async () => {
			await this.refresh();
			new Notice("Shopping list refreshed");
		});

		const fromPlansBtn = toolbar.createEl("button", { cls: "action-btn", text: "From planned (7d)" });
		fromPlansBtn.addEventListener("click", () => void this.generateFromPlanned());

		const addItemBtn = toolbar.createEl("button", { cls: "action-btn primary", text: "+ Add item" });
		addItemBtn.addEventListener("click", () => this.openAddItemModal());
	}

	private async generateFromPlanned() {
		const start = toLocalDateString(new Date());
		const endDate = new Date();
		endDate.setDate(endDate.getDate() + 6);
		const end = toLocalDateString(endDate);
		const plans = await this.loadPlansInRange(start, end);
		const suggested = buildShoppingListFromPlans(
			plans,
			start,
			end,
			this.ingredients,
			this.ingredientServings
		);
		if (suggested.length === 0) {
			new Notice("No planned ingredients in the next 7 days");
			return;
		}
		this.shoppingItems = mergeShoppingListItems(this.shoppingItems, suggested);
		await this.saveShopping();
		this.renderShoppingBody();
		new Notice(`Added ${suggested.length} items from planned meals`);
	}

	private async loadPlansInRange(start: string, end: string): Promise<Map<string, DayPlan | null>> {
		const map = new Map<string, DayPlan | null>();
		const base = this.plugin.settings.mealsBasePath;
		const startD = new Date(start + "T12:00:00");
		const endD = new Date(end + "T12:00:00");
		for (let d = new Date(startD); d <= endD; d.setDate(d.getDate() + 1)) {
			const date = toLocalDateString(d);
			const path = `${base}/${date}.json`;
			try {
				const file = this.plugin.app.vault.getAbstractFileByPath(path);
				if (file) {
					const content = await this.plugin.app.vault.cachedRead(file as any);
					map.set(date, parseDayPlan(content));
				}
			} catch {
				map.set(date, null);
			}
		}
		return map;
	}

	private openAddItemModal() {
		const modal = new AddShoppingItemModal(
			this.plugin.app,
			this.ingredients,
			this.ingredientServings,
			async (item) => {
				this.shoppingItems = mergeShoppingListItem(
					this.shoppingItems,
					item.ingredient_id,
					item.quantity,
					item.unit
				);
				await this.saveShopping();
				this.renderShoppingBody();
				new Notice("Added to shopping list");
			}
		);
		modal.open();
	}

	private renderShoppingSection() {
		if (!this.widgetEl) return;

		const section = this.widgetEl.createEl("div", { cls: "shopping-section" });
		section.createEl("h2", { text: "Shopping list" });

		const wrapper = section.createEl("div", { cls: "shopping-table-wrapper" });
		const table = wrapper.createEl("table", { cls: "shopping-table" });
		const thead = table.createEl("thead");
		const headRow = thead.createEl("tr");
		for (const col of ["Ingredient", "Qty", "Unit", "", ""]) {
			headRow.createEl("th", { text: col });
		}
		this.shoppingBody = table.createEl("tbody");
		this.renderShoppingBody();
	}

	private renderRestockSection() {
		if (!this.widgetEl) return;

		const section = this.widgetEl.createEl("div", { cls: "restock-section" });
		section.createEl("h2", { text: "Restock log" });

		const wrapper = section.createEl("div", { cls: "restock-table-wrapper" });
		const table = wrapper.createEl("table", { cls: "restock-table" });
		const thead = table.createEl("thead");
		const headRow = thead.createEl("tr");
		for (const col of ["When", "Ingredient", "Qty", "Unit", "Notes", ""]) {
			headRow.createEl("th", { text: col });
		}
		this.restockBody = table.createEl("tbody");
		this.renderRestockBody();
	}

	private getFilteredShoppingItems(): ShoppingListItem[] {
		const query = this.searchInput?.value.toLowerCase().trim() ?? "";
		if (!query) return this.shoppingItems;

		return this.shoppingItems.filter(item => {
			const ing = this.ingredients.find(i => i.ingredient === item.ingredient_id);
			const name = ing ? getIngredientDisplayName(ing).toLowerCase() : item.ingredient_id.toLowerCase();
			return name.includes(query) || item.ingredient_id.toLowerCase().includes(query);
		});
	}

	private renderShoppingBody() {
		if (!this.shoppingBody) return;
		this.shoppingBody.empty();

		const items = this.getFilteredShoppingItems();
		if (items.length === 0) {
			const row = this.shoppingBody.createEl("tr", { cls: "empty-row" });
			const cell = row.createEl("td");
			cell.setAttribute("colspan", "5");
			cell.textContent =
				this.shoppingItems.length === 0
					? "Nothing on the shopping list yet."
					: "No items match your search.";
			return;
		}

		for (const item of items) {
			this.shoppingBody.appendChild(this.createShoppingRow(item));
		}
	}

	private createShoppingRow(item: ShoppingListItem): HTMLTableRowElement {
		const row = document.createElement("tr");
		row.className = "shopping-row";

		const ing = this.ingredients.find(i => i.ingredient === item.ingredient_id);
		row.createEl("td", {
			cls: "shopping-ingredient-cell",
			text: ing ? getIngredientDisplayName(ing) : item.ingredient_id,
		});

		const qtyTd = row.createEl("td", { cls: "shopping-qty-cell" });
		const qtyInput = qtyTd.createEl("input", {
			type: "number",
			cls: "shopping-qty-input",
			attr: { min: "0.1", step: "0.1" },
		}) as HTMLInputElement;
		qtyInput.value = String(item.quantity);
		qtyInput.addEventListener("change", async () => {
			const quantity = parseFloat(qtyInput.value);
			if (isNaN(quantity) || quantity <= 0) {
				qtyInput.value = String(item.quantity);
				new Notice("Quantity must be greater than zero");
				return;
			}
			item.quantity = quantity;
			await this.saveShopping();
		});

		const unitTd = row.createEl("td", { cls: "shopping-unit-cell" });
		const unitSelect = unitTd.createEl("select", { cls: "shopping-unit-select" }) as HTMLSelectElement;
		if (ing) {
			const servings = getAvailableServings(ing, this.ingredientServings);
			for (const serving of servings) {
				const opt = unitSelect.createEl("option", { value: serving.id, text: serving.label });
				if (serving.id === item.unit) opt.selected = true;
			}
			if (item.unit && !servings.some(s => s.id === item.unit)) {
				const legacy = unitSelect.createEl("option", { value: item.unit, text: item.unit });
				legacy.selected = true;
			}
		} else {
			unitSelect.createEl("option", { value: item.unit, text: item.unit || "—" });
		}
		unitSelect.addEventListener("change", async () => {
			item.unit = unitSelect.value;
			await this.saveShopping();
		});

		const removeTd = row.createEl("td", { cls: "actions-cell" });
		mountDeleteButton(removeTd, {
			label: "Remove from shopping list",
			confirmMessage: "Remove this item from the shopping list?",
			onDelete: async () => {
				this.shoppingItems = this.shoppingItems.filter(i => i.id !== item.id);
				await this.saveShopping();
				this.renderShoppingBody();
			},
		});

		const addTd = row.createEl("td", { cls: "actions-cell" });
		mountIconButton(addTd, {
			label: "Add to inventory",
			icon: "refrigerator",
			title: "Add to inventory",
			onClick: () => void this.restockItem(item),
		});

		return row;
	}

	private renderRestockBody() {
		if (!this.restockBody) return;
		this.restockBody.empty();

		const entries = sortRestockNewestFirst(this.restockEntries);
		if (entries.length === 0) {
			const row = this.restockBody.createEl("tr", { cls: "empty-row" });
			const cell = row.createEl("td");
			cell.setAttribute("colspan", "6");
			cell.textContent = "No restock entries yet.";
			return;
		}

		for (const entry of entries) {
			this.restockBody.appendChild(this.createRestockRow(entry));
		}
	}

	private createRestockRow(entry: RestockEntry): HTMLTableRowElement {
		const row = document.createElement("tr");
		row.className = "restock-row";

		row.createEl("td", { cls: "restock-when-cell", text: formatRestockWhen(entry.restocked_at) });

		const ing = this.ingredients.find(i => i.ingredient === entry.ingredient_id);
		row.createEl("td", {
			cls: "restock-ingredient-cell",
			text: ing ? getIngredientDisplayName(ing) : entry.ingredient_id,
		});

		row.createEl("td", { cls: "numeric-cell", text: String(entry.quantity) });
		row.createEl("td", { text: entry.unit });
		row.createEl("td", { cls: "restock-notes-cell", text: entry.notes || "—" });

		const actionsTd = row.createEl("td", { cls: "actions-cell shopping-restock-actions" });

		mountIconButton(actionsTd, {
			label: "Edit restock entry",
			icon: "pencil",
			onClick: () => {
				const modal = new RestockEditModal(
					this.plugin.app,
					entry,
					this.ingredients,
					this.ingredientServings,
					async updated => {
						await this.updateRestockEntry(updated);
					}
				);
				modal.open();
			},
		});

		mountDeleteButton(actionsTd, {
			label: "Delete restock entry",
			confirmMessage: "Delete this restock log entry? (Inventory lot is kept.)",
			onDelete: async () => {
				this.restockEntries = this.restockEntries.filter(e => e.id !== entry.id);
				await this.saveRestock();
				this.renderRestockBody();
			},
		});

		return row;
	}

	private async saveShopping() {
		await saveShoppingListToVault(
			this.plugin.app,
			this.plugin.settings.shoppingListFilePath,
			this.shoppingItems
		);
	}

	private async saveRestock() {
		await saveRestockLogToVault(
			this.plugin.app,
			this.plugin.settings.restockLogFilePath,
			this.restockEntries
		);
	}

	private async restockItem(item: ShoppingListItem) {
		const ing = this.ingredients.find(i => i.ingredient === item.ingredient_id);
		const label = ing ? getIngredientDisplayName(ing) : item.ingredient_id;

		const lots = await loadInventoryLotsFromVault(
			this.plugin.app,
			this.plugin.settings.inventoryLotsFilePath
		);

		const { lots: updatedLots, lot, restockEntry, merged } = restockFromShoppingItem(item, lots, { label });

		await saveInventoryLotsToVault(
			this.plugin.app,
			this.plugin.settings.inventoryLotsFilePath,
			updatedLots
		);

		this.restockEntries.push(restockEntry);
		await this.saveRestock();

		this.shoppingItems = this.shoppingItems.filter(i => i.id !== item.id);
		await this.saveShopping();

		this.renderShoppingBody();
		this.renderRestockBody();
		new Notice(merged ? `Merged ${label} into existing lot` : `Added ${label} to inventory`);
	}

	private async updateRestockEntry(updated: RestockEntry) {
		const index = this.restockEntries.findIndex(e => e.id === updated.id);
		if (index < 0) return;

		this.restockEntries[index] = updated;
		await this.saveRestock();

		if (updated.lot_id) {
			const synced = await updateInventoryLotById(
				this.plugin.app,
				this.plugin.settings.inventoryLotsFilePath,
				updated.lot_id,
				{ quantity: updated.quantity, unit: updated.unit }
			);
			if (!synced) {
				new Notice("Restock log updated; linked inventory lot not found");
			}
		}

		this.renderRestockBody();
		new Notice("Restock entry updated");
	}
}

class AddShoppingItemModal extends Modal {
	constructor(
		app: any,
		private ingredients: Ingredient[],
		private ingredientServings: IngredientServingRow[],
		private onSave: (item: ShoppingListItem) => Promise<void>
	) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.createEl("h2", { text: "Add to shopping list" });

		const ingSelect = contentEl.createEl("select", { cls: "ingredient-select" }) as HTMLSelectElement;
		ingSelect.createEl("option", { value: "", text: "— Select —" });
		for (const ing of this.ingredients) {
			ingSelect.createEl("option", { value: ing.ingredient, text: getIngredientDisplayName(ing) });
		}

		const qtyInput = contentEl.createEl("input", { type: "number", attr: { min: "0.1", step: "0.1" } }) as HTMLInputElement;
		qtyInput.value = "1";

		const unitSelect = contentEl.createEl("select", { cls: "part-unit-select" }) as HTMLSelectElement;
		const syncUnits = () => {
			unitSelect.empty();
			const ing = this.ingredients.find(i => i.ingredient === ingSelect.value);
			if (!ing) return;
			for (const s of getAvailableServings(ing, this.ingredientServings)) {
				unitSelect.createEl("option", { value: s.id, text: s.label });
			}
		};
		ingSelect.addEventListener("change", syncUnits);

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		actions.createEl("button", { cls: "mod-cta", text: "Add" }).addEventListener("click", async () => {
			const ingredient_id = ingSelect.value;
			if (!ingredient_id) {
				new Notice("Select an ingredient");
				return;
			}
			await this.onSave({
				id: generateShoppingId(),
				ingredient_id,
				quantity: parseFloat(qtyInput.value) || 1,
				unit: unitSelect.value,
				added_date: toLocalDateString(new Date()),
				notes: "",
			});
			this.close();
		});
		actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
	}

	onClose() {
		this.contentEl.empty();
	}
}
