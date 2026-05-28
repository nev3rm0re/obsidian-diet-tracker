import { Modal, Notice } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { parseIngredientsCSV, type Ingredient } from "../utils/ingredients-csv";
import { parseIngredientServingsCSV, type IngredientServingRow } from "../utils/ingredient-servings-csv";
import { parseInventoryCSV, type InventoryItem } from "../utils/inventory-csv";
import {
	getAvailableServings,
	getDefaultPartUnit,
} from "../utils/ingredient-serving-resolver";
import {
	parseInventoryLotsCSV,
	formatInventoryLotsCSV,
	type InventoryLot,
	type LotState,
	computeUrgency,
	generateLotId,
	formatLotRemaining
} from "../utils/inventory-lots-csv";
import { migrateInventoryToLots, type MigrationSuggestion } from "../utils/inventory-migration";
import { getIngredientDisplayName } from "../utils/ingredient-display";

function formatQuantity(value: number | null): string {
	if (value === null) return "—";
	if (Number.isInteger(value)) return String(value);
	return value.toFixed(1);
}

function ingredientLabel(ingredients: Ingredient[], ingredientId: string): string {
	const ing = ingredients.find(i => i.ingredient === ingredientId);
	return ing ? getIngredientDisplayName(ing) : ingredientId.replace(/_/g, " ");
}

export class InventoryDatabase {
	private container: HTMLElement;
	private plugin: DietTrackerPlugin;
	private widgetEl: HTMLElement | null = null;
	private lots: InventoryLot[] = [];
	private ingredients: Ingredient[] = [];
	private ingredientServings: IngredientServingRow[] = [];
	private tableBody: HTMLElement | null = null;
	private searchInput: HTMLInputElement | null = null;
	private filterState: "all" | "expiring" = "all";
	private filteredLots: InventoryLot[] = [];

	constructor(container: HTMLElement, plugin: DietTrackerPlugin) {
		this.container = container;
		this.plugin = plugin;
	}

	private get inventoryLotsFilePath(): string {
		return this.plugin.settings.inventoryLotsFilePath;
	}

	private get legacyInventoryFilePath(): string {
		return this.plugin.settings.inventoryFilePath;
	}

	async render() {
		this.widgetEl = this.container.createEl("div", { cls: "inventory-database inventory-lots-database" });
		await this.loadData();
		this.filteredLots = [...this.lots];
		this.renderToolbar();
		this.renderTable();
	}

	private async loadData() {
		await Promise.all([this.loadLots(), this.loadIngredients(), this.loadIngredientServings()]);
	}

	private async loadLots() {
		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.inventoryLotsFilePath);
			if (file) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.lots = parseInventoryLotsCSV(content);
			} else {
				this.lots = [];
			}
		} catch {
			this.lots = [];
		}
	}

	private async loadIngredients() {
		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.plugin.settings.ingredientsFilePath);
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
			const file = this.plugin.app.vault.getAbstractFileByPath(
				this.plugin.settings.ingredientServingsFilePath
			);
			if (file) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.ingredientServings = parseIngredientServingsCSV(content);
			} else {
				this.ingredientServings = [];
			}
		} catch {
			this.ingredientServings = [];
		}
	}

	private renderToolbar() {
		if (!this.widgetEl) return;

		const toolbar = this.widgetEl.createEl("div", { cls: "inventory-toolbar" });

		const searchGroup = toolbar.createEl("div", { cls: "search-group" });
		this.searchInput = searchGroup.createEl("input", {
			type: "text",
			cls: "search-input",
			placeholder: "Search lots..."
		}) as HTMLInputElement;
		this.searchInput.addEventListener("input", () => this.filterLots());

		const filterGroup = toolbar.createEl("div", { cls: "filter-group" });
		const allBtn = filterGroup.createEl("button", {
			cls: `filter-btn${this.filterState === "all" ? " active" : ""}`,
			text: "All"
		});
		allBtn.addEventListener("click", () => {
			this.filterState = "all";
			this.updateFilterButtons(filterGroup);
			this.filterLots();
		});

		const expiringBtn = filterGroup.createEl("button", {
			cls: `filter-btn${this.filterState === "expiring" ? " active" : ""}`,
			text: "Expiring"
		});
		expiringBtn.addEventListener("click", () => {
			this.filterState = "expiring";
			this.updateFilterButtons(filterGroup);
			this.filterLots();
		});

		const actions = toolbar.createEl("div", { cls: "toolbar-actions" });

		const migrateBtn = actions.createEl("button", { cls: "migrate-btn", text: "Migrate legacy" });
		migrateBtn.setAttribute("title", "Import from flat inventory.csv");
		migrateBtn.addEventListener("click", () => this.openMigrationModal());

		const addBtn = actions.createEl("button", { cls: "add-btn", text: "+ Add Lot" });
		addBtn.addEventListener("click", () => this.openAddModal());

		const refreshBtn = actions.createEl("button", { cls: "refresh-btn", text: "↻" });
		refreshBtn.addEventListener("click", () => this.refresh());
	}

	private updateFilterButtons(filterGroup: HTMLElement) {
		const buttons = filterGroup.querySelectorAll(".filter-btn");
		buttons.forEach((btn, i) => {
			const active = (i === 0 && this.filterState === "all") || (i === 1 && this.filterState === "expiring");
			btn.classList.toggle("active", active);
		});
	}

	private filterLots() {
		const query = this.searchInput?.value.toLowerCase() || "";

		this.filteredLots = this.lots.filter(lot => {
			if (this.filterState === "expiring") {
				const urgency = computeUrgency(lot);
				if (!["expired", "critical", "soon"].includes(urgency.tier)) return false;
			}

			if (!query) return true;
			return (
				lot.label.toLowerCase().includes(query) ||
				lot.ingredient_id.toLowerCase().includes(query) ||
				lot.notes.toLowerCase().includes(query)
			);
		});

		this.renderTableBody();
	}

	private renderTable() {
		if (!this.widgetEl) return;

		const tableWrapper = this.widgetEl.createEl("div", { cls: "inventory-table-wrapper" });
		const table = tableWrapper.createEl("table", { cls: "inventory-table inventory-lots-table" });

		const thead = table.createEl("thead");
		const headerRow = thead.createEl("tr");
		["Label", "Ingredient", "State", "Qty", "Use by", "Status", ""].forEach(label => {
			headerRow.createEl("th", { text: label });
		});

		this.tableBody = table.createEl("tbody");
		this.renderTableBody();
	}

	private renderTableBody() {
		if (!this.tableBody) return;
		this.tableBody.empty();

		if (this.filteredLots.length === 0) {
			const emptyRow = this.tableBody.createEl("tr", { cls: "empty-row" });
			const emptyCell = emptyRow.createEl("td");
			emptyCell.setAttribute("colspan", "7");
			emptyCell.textContent = this.lots.length === 0
				? "No inventory lots. Add a lot or migrate from legacy inventory.csv."
				: "No lots match your filter.";
			return;
		}

		this.filteredLots.forEach(lot => {
			this.tableBody?.appendChild(this.createLotRow(lot));
		});
	}

	private createLotRow(lot: InventoryLot): HTMLTableRowElement {
		const row = document.createElement("tr");
		row.className = "inventory-row inventory-lot-row";

		const labelCell = row.createEl("td", { cls: "lot-label-cell", text: lot.label });

		const ingCell = row.createEl("td", { cls: "ingredient-link-cell" });
		if (lot.ingredient_id) {
			ingCell.createEl("span", {
				cls: "ingredient-link",
				text: ingredientLabel(this.ingredients, lot.ingredient_id)
			});
		} else {
			ingCell.createEl("span", { cls: "unlinked-badge", text: "Unlinked" });
		}

		row.createEl("td", { cls: "state-cell", text: lot.state });
		row.createEl("td", { cls: "numeric-cell", text: formatLotRemaining(lot) });

		const urgency = computeUrgency(lot);
		const useByCell = row.createEl("td", { cls: "use-by-cell" });
		useByCell.textContent = urgency.useBy || "—";

		const statusCell = row.createEl("td", { cls: "urgency-cell" });
		const badge = statusCell.createEl("span", {
			cls: `urgency-badge urgency-${urgency.tier}`,
			text: this.urgencyLabel(urgency.tier, urgency.daysLeft)
		});

		const actionsCell = row.createEl("td", { cls: "actions-cell" });

		const editBtn = actionsCell.createEl("button", { cls: "edit-lot-btn", text: "Edit" });
		editBtn.addEventListener("click", () => this.openEditModal(lot));

		const deleteBtn = actionsCell.createEl("button", { cls: "delete-row-btn", text: "×" });
		deleteBtn.addEventListener("click", async () => {
			if (confirm(`Delete lot "${lot.label}"?`)) {
				await this.deleteLot(lot);
				new Notice(`Deleted ${lot.label}`);
			}
		});

		if (!lot.ingredient_id) {
			row.addClass("unlinked-lot");
		}

		return row;
	}

	private urgencyLabel(tier: string, daysLeft: number | null): string {
		switch (tier) {
			case "expired": return "Expired";
			case "critical": return daysLeft === 0 ? "Today" : `${daysLeft}d`;
			case "soon": return `${daysLeft}d`;
			case "ok": return "OK";
			default: return "—";
		}
	}

	private openAddModal(preselectedIngredientId?: string) {
		const modal = new LotModal(
			this.plugin.app,
			this.ingredients,
			this.ingredientServings,
			null,
			preselectedIngredientId,
			async (lot) => {
				this.lots.push(lot);
				await this.saveLots();
				this.filterLots();
				new Notice(`Added lot: ${lot.label}`);
			}
		);
		modal.open();
	}

	openAddModalForIngredient(ingredientId: string) {
		this.openAddModal(ingredientId);
	}

	private openEditModal(lot: InventoryLot) {
		const modal = new LotModal(
			this.plugin.app,
			this.ingredients,
			this.ingredientServings,
			lot,
			undefined,
			async (updated) => {
			const index = this.lots.findIndex(l => l.id === lot.id);
			if (index >= 0) {
				this.lots[index] = updated;
				await this.saveLots();
				this.filterLots();
				new Notice(`Updated ${updated.label}`);
			}
		});
		modal.open();
	}

	private async deleteLot(lot: InventoryLot) {
		this.lots = this.lots.filter(l => l.id !== lot.id);
		await this.saveLots();
		this.filterLots();
	}

	private openMigrationModal() {
		const modal = new MigrationModal(
			this.plugin.app,
			this.plugin,
			this.ingredients,
			async (newLots) => {
				this.lots.push(...newLots);
				await this.saveLots();
				this.filterLots();
				new Notice(`Migrated ${newLots.length} lots`);
			}
		);
		modal.open();
	}

	private async saveLots() {
		const csvContent = formatInventoryLotsCSV(this.lots);
		const file = this.plugin.app.vault.getAbstractFileByPath(this.inventoryLotsFilePath);
		if (file) {
			await this.plugin.app.vault.modify(file as any, csvContent);
		} else {
			await this.ensureDirectoryExists(this.inventoryLotsFilePath);
			await this.plugin.app.vault.create(this.inventoryLotsFilePath, csvContent);
		}
	}

	private async ensureDirectoryExists(filePath: string) {
		const parts = filePath.split("/");
		parts.pop();
		if (parts.length === 0) return;

		let currentPath = "";
		for (const part of parts) {
			currentPath = currentPath ? `${currentPath}/${part}` : part;
			const folder = this.plugin.app.vault.getAbstractFileByPath(currentPath);
			if (!folder) {
				await this.plugin.app.vault.createFolder(currentPath);
			}
		}
	}

	async refresh() {
		await this.loadData();
		this.filterLots();
		new Notice("Inventory lots refreshed");
	}

	destroy() {
		if (this.widgetEl) {
			this.widgetEl.remove();
		}
	}
}

class LotModal extends Modal {
	private ingredients: Ingredient[];
	private ingredientServings: IngredientServingRow[];
	private lot: InventoryLot | null;
	private preselectedIngredientId?: string;
	private onSave: (lot: InventoryLot) => Promise<void>;

	constructor(
		app: any,
		ingredients: Ingredient[],
		ingredientServings: IngredientServingRow[],
		lot: InventoryLot | null,
		preselectedIngredientId: string | undefined,
		onSave: (lot: InventoryLot) => Promise<void>
	) {
		super(app);
		this.ingredients = ingredients;
		this.ingredientServings = ingredientServings;
		this.lot = lot;
		this.preselectedIngredientId = preselectedIngredientId;
		this.onSave = onSave;
	}

	private populateUnitSelect(
		unitSelect: HTMLSelectElement,
		ingredient: Ingredient | undefined,
		currentUnit: string
	): string {
		unitSelect.empty();

		if (!ingredient) {
			unitSelect.disabled = true;
			const opt = unitSelect.createEl("option", { value: "", text: "—" });
			opt.selected = true;
			return "";
		}

		unitSelect.disabled = false;
		const servings = getAvailableServings(ingredient, this.ingredientServings);
		const preferred = currentUnit.trim() || getDefaultPartUnit(ingredient, this.ingredientServings);

		for (const serving of servings) {
			const opt = unitSelect.createEl("option", { value: serving.id, text: serving.label });
			if (serving.id === preferred) {
				opt.selected = true;
			}
		}

		if (preferred && !servings.some(s => s.id === preferred)) {
			const legacyOpt = unitSelect.createEl("option", { value: preferred, text: preferred });
			legacyOpt.selected = true;
		}

		return unitSelect.value || preferred;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("lot-modal");

		contentEl.createEl("h2", { text: this.lot ? "Edit Lot" : "Add Lot" });

		const form = contentEl.createEl("div", { cls: "lot-form" });

		const labelGroup = form.createEl("div", { cls: "input-group" });
		labelGroup.createEl("label", { text: "Label *" });
		const labelInput = labelGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		labelInput.value = this.lot?.label || "";
		labelInput.placeholder = "e.g., pancetta pack 1";
		if (!this.lot && this.preselectedIngredientId) {
			const preselected = this.ingredients.find(i => i.ingredient === this.preselectedIngredientId);
			if (preselected && !labelInput.value) {
				labelInput.value = getIngredientDisplayName(preselected);
			}
		}

		const ingGroup = form.createEl("div", { cls: "input-group" });
		ingGroup.createEl("label", { text: "Ingredient *" });
		const ingSelect = ingGroup.createEl("select", { cls: "ingredient-select" }) as HTMLSelectElement;
		ingSelect.createEl("option", { value: "", text: "— Select ingredient —" });
		this.ingredients.forEach(ing => {
			ingSelect.createEl("option", {
				value: ing.ingredient,
				text: `${getIngredientDisplayName(ing)} (${ing.unit})`
			});
		});
		if (this.lot?.ingredient_id) {
			ingSelect.value = this.lot.ingredient_id;
		} else if (this.preselectedIngredientId) {
			ingSelect.value = this.preselectedIngredientId;
		}

		const row1 = form.createEl("div", { cls: "form-row three-col" });

		const stateGroup = row1.createEl("div", { cls: "input-group" });
		stateGroup.createEl("label", { text: "State" });
		const stateSelect = stateGroup.createEl("select") as HTMLSelectElement;
		(["closed", "open", "leftover"] as LotState[]).forEach(s => {
			stateSelect.createEl("option", { value: s, text: s });
		});
		stateSelect.value = this.lot?.state || "closed";

		const qtyGroup = row1.createEl("div", { cls: "input-group" });
		qtyGroup.createEl("label", { text: "Remaining qty" });
		const qtyInput = qtyGroup.createEl("input", { type: "number" }) as HTMLInputElement;
		qtyInput.step = "0.1";
		qtyInput.value = this.lot?.quantity != null ? String(this.lot.quantity) : "";
		qtyInput.placeholder = "e.g., 300";

		const unitGroup = row1.createEl("div", { cls: "input-group" });
		unitGroup.createEl("label", { text: "Unit" });
		const unitSelect = unitGroup.createEl("select", { cls: "part-unit-select" }) as HTMLSelectElement;
		let selectedUnit = this.lot?.unit || "";

		const syncUnitsForIngredient = () => {
			const ingredient = this.ingredients.find(i => i.ingredient === ingSelect.value);
			selectedUnit = this.populateUnitSelect(unitSelect, ingredient, selectedUnit);
		};

		syncUnitsForIngredient();
		ingSelect.addEventListener("change", () => {
			selectedUnit = "";
			syncUnitsForIngredient();
		});
		unitSelect.addEventListener("change", () => {
			selectedUnit = unitSelect.value;
		});

		const row2 = form.createEl("div", { cls: "form-row three-col" });

		const packSizeGroup = row2.createEl("div", { cls: "input-group" });
		packSizeGroup.createEl("label", { text: "Pack size (when opened)" });
		const packSizeInput = packSizeGroup.createEl("input", { type: "number" }) as HTMLInputElement;
		packSizeInput.step = "0.1";
		packSizeInput.value = this.lot?.pack_size != null ? String(this.lot.pack_size) : "";
		packSizeInput.placeholder = "e.g., 400";

		const expiryGroup = row2.createEl("div", { cls: "input-group" });
		expiryGroup.createEl("label", { text: "Expiry date" });
		const expiryInput = expiryGroup.createEl("input", { type: "date" }) as HTMLInputElement;
		expiryInput.value = this.lot?.expiry_date || "";

		const openedGroup = row2.createEl("div", { cls: "input-group" });
		openedGroup.createEl("label", { text: "Opened date" });
		const openedInput = openedGroup.createEl("input", { type: "date" }) as HTMLInputElement;
		openedInput.value = this.lot?.opened_date || "";

		const daysGroup = row2.createEl("div", { cls: "input-group" });
		daysGroup.createEl("label", { text: "Days after open" });
		const daysInput = daysGroup.createEl("input", { type: "number" }) as HTMLInputElement;
		daysInput.value = this.lot?.days_after_open != null ? String(this.lot.days_after_open) : "";

		const notesGroup = form.createEl("div", { cls: "input-group full-width" });
		notesGroup.createEl("label", { text: "Notes" });
		const notesInput = notesGroup.createEl("textarea") as HTMLTextAreaElement;
		notesInput.value = this.lot?.notes || "";
		notesInput.rows = 2;

		const skipGroup = form.createEl("div", { cls: "input-group full-width" });
		const skipLabel = skipGroup.createEl("label", { cls: "checkbox-label" });
		const skipCheckbox = skipLabel.createEl("input", { type: "checkbox" }) as HTMLInputElement;
		skipCheckbox.checked = this.lot?.skip_use_first ?? false;
		skipLabel.createSpan({ text: " Exclude from Use First (long shelf life / not urgent)" });

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		const saveBtn = actions.createEl("button", { cls: "mod-cta", text: "Save" });
		saveBtn.addEventListener("click", async () => {
			if (!labelInput.value.trim()) {
				new Notice("Label is required");
				return;
			}
			if (!ingSelect.value) {
				new Notice("Ingredient link is required");
				return;
			}

			const lot: InventoryLot = {
				id: this.lot?.id || generateLotId(),
				ingredient_id: ingSelect.value,
				label: labelInput.value.trim(),
				state: stateSelect.value as LotState,
				quantity: qtyInput.value ? parseFloat(qtyInput.value) : null,
				unit: unitSelect.value.trim(),
				expiry_date: expiryInput.value,
				opened_date: openedInput.value,
				days_after_open: daysInput.value ? parseInt(daysInput.value, 10) : null,
				pack_size: packSizeInput.value ? parseFloat(packSizeInput.value) : null,
				skip_use_first: skipCheckbox.checked,
				notes: notesInput.value
			};

			await this.onSave(lot);
			this.close();
		});

		const cancelBtn = actions.createEl("button", { text: "Cancel" });
		cancelBtn.addEventListener("click", () => this.close());
	}

	onClose() {
		this.contentEl.empty();
	}
}

class MigrationModal extends Modal {
	private plugin: DietTrackerPlugin;
	private ingredients: Ingredient[];
	private onSave: (lots: InventoryLot[]) => Promise<void>;
	private suggestions: MigrationSuggestion[] = [];

	constructor(
		app: any,
		plugin: DietTrackerPlugin,
		ingredients: Ingredient[],
		onSave: (lots: InventoryLot[]) => Promise<void>
	) {
		super(app);
		this.plugin = plugin;
		this.ingredients = ingredients;
		this.onSave = onSave;
	}

	async onOpen() {
		const { contentEl } = this;
		contentEl.addClass("migration-modal");

		contentEl.createEl("h2", { text: "Migrate Legacy Inventory" });

		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.plugin.settings.inventoryFilePath);
			if (!file) {
				contentEl.createEl("p", { text: "No legacy inventory.csv found." });
				return;
			}

			const content = await this.plugin.app.vault.cachedRead(file as any);
			const items = parseInventoryCSV(content);
			this.suggestions = migrateInventoryToLots(items, this.ingredients);

			contentEl.createEl("p", {
				text: `Found ${items.length} legacy items. Review suggested ingredient links below.`
			});

			const list = contentEl.createEl("div", { cls: "migration-list" });

			this.suggestions.forEach((suggestion, index) => {
				const row = list.createEl("div", { cls: "migration-row" });

				row.createEl("span", { cls: "migration-label", text: suggestion.legacyItem.item });

				const select = row.createEl("select", { cls: "migration-ingredient-select" }) as HTMLSelectElement;
				select.createEl("option", { value: "", text: "— No link —" });
				this.ingredients.forEach(ing => {
					select.createEl("option", {
						value: ing.ingredient,
						text: getIngredientDisplayName(ing)
					});
				});
				if (suggestion.suggestedIngredientId) {
					select.value = suggestion.suggestedIngredientId;
				}

				select.dataset.index = String(index);

				const scoreSpan = row.createEl("span", { cls: "migration-score" });
				scoreSpan.textContent = suggestion.score > 0 ? `score: ${suggestion.score}` : "";
			});

			const actions = contentEl.createEl("div", { cls: "modal-actions" });
			const migrateBtn = actions.createEl("button", { cls: "mod-cta", text: "Import as lots" });
			migrateBtn.addEventListener("click", async () => {
				const selects = list.querySelectorAll(".migration-ingredient-select") as NodeListOf<HTMLSelectElement>;
				const lots: InventoryLot[] = [];

				selects.forEach(select => {
					const index = parseInt(select.dataset.index || "0", 10);
					const suggestion = this.suggestions[index];
					const lot = { ...suggestion.lot };
					lot.ingredient_id = select.value;
					lots.push(lot);
				});

				await this.onSave(lots);
				this.close();
			});

			const cancelBtn = actions.createEl("button", { text: "Cancel" });
			cancelBtn.addEventListener("click", () => this.close());

		} catch {
			contentEl.createEl("p", { text: "Failed to read legacy inventory." });
		}
	}

	onClose() {
		this.contentEl.empty();
	}
}
