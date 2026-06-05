import { Modal, Notice, setIcon } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { parseIngredientsCSV, type Ingredient } from "@diet-tracker/core";
import { parseIngredientServingsCSV, type IngredientServingRow } from "@diet-tracker/core";
import { parseInventoryCSV, INVENTORY_CSV_IMPORT_PATH } from "@diet-tracker/core";
import {
	getAvailableServings,
	getDefaultPartUnit,
	buildInventoryOverview,
	type InventorySortMode,
	type InventoryOverview,
	type InventoryPresentRow,
	type InventoryMissingRow,
	type InventoryLot,
	generateLotId,
	parseDayPlan,
	type DayPlan,
	formatLotDisplayParts,
	remindDaysLeft,
	formatRemindDaysLabel,
	reconcileLot,
	type ReconcileReason,
	formatLocalTimeHHmm,
} from "@diet-tracker/core";
import {
	loadInventoryLotsFromVault,
	saveInventoryLotsToVault,
} from "../utils/inventory-vault";
import { appendLoggedSlotToDay } from "../utils/day-plan-vault";
import { migrateInventoryToLots, type MigrationSuggestion } from "@diet-tracker/core";
import { migrateLegacyLotUnit, lotUnitNeedsFix } from "@diet-tracker/core";
import { getIngredientDisplayName } from "@diet-tracker/core";
import { mountDeleteButton, mountIconButton } from "../ui/diet-actions";
import { toLocalDateString } from "@diet-tracker/core";
import { openIngredientEditModal } from "../utils/ingredient-editor-modal";

function ingredientLabel(ingredients: Ingredient[], ingredientId: string): string {
	const ing = ingredients.find(i => i.ingredient === ingredientId);
	return ing ? getIngredientDisplayName(ing) : ingredientId.replace(/_/g, " ");
}

function missingReasonLabel(reason: InventoryMissingRow["reason"]): string {
	switch (reason) {
		case "logged": return "Eaten (7d)";
		case "planned": return "Planned (7d)";
		case "both": return "Eaten + planned";
	}
}

export class InventoryDatabase {
	private container: HTMLElement;
	private plugin: DietTrackerPlugin;
	private widgetEl: HTMLElement | null = null;
	private lots: InventoryLot[] = [];
	private ingredients: Ingredient[] = [];
	private ingredientServings: IngredientServingRow[] = [];
	private overviewEl: HTMLElement | null = null;
	private inStockBody: HTMLElement | null = null;
	private missingBody: HTMLElement | null = null;
	private searchInput: HTMLInputElement | null = null;
	private sortMode: InventorySortMode = "frequency";
	private overview: InventoryOverview | null = null;

	constructor(container: HTMLElement, plugin: DietTrackerPlugin) {
		this.container = container;
		this.plugin = plugin;
	}

	private get inventoryLotsFilePath(): string {
		return this.plugin.settings.inventoryLotsFilePath;
	}

	async render() {
		this.widgetEl = this.container.createEl("div", { cls: "inventory-database inventory-lots-database" });
		await this.loadData();
		this.renderToolbar();
		this.renderReviewBanner();
		this.overviewEl = this.widgetEl.createEl("div", { cls: "inventory-overview" });
		await this.renderOverview();
	}

	private renderReviewBanner() {
		if (!this.widgetEl) return;
		const reviewDay = this.plugin.settings.inventoryReviewWeekday;
		if (reviewDay < 0 || new Date().getDay() !== reviewDay) return;

		const banner = this.widgetEl.createEl("div", { cls: "inventory-review-banner" });
		setIcon(banner.createSpan({ cls: "inventory-review-icon" }), "clipboard-check");
		banner.createSpan({
			cls: "inventory-review-text",
			text: "Inventory review day — reconcile each lot's actual vs tracked count using the scale action.",
		});
	}

	private async loadData() {
		await Promise.all([this.loadLots(), this.loadIngredients(), this.loadIngredientServings()]);
		await this.normalizeLotUnits();
	}

	private async normalizeLotUnits() {
		let changed = false;
		this.lots = this.lots.map(lot => {
			const migrated = migrateLegacyLotUnit(lot, this.ingredientServings);
			if (migrated.unit !== lot.unit || migrated.quantity !== lot.quantity) {
				changed = true;
			}
			return migrated;
		});
		if (changed) {
			await this.saveLots();
		}
	}

	private async loadLots() {
		this.lots = await loadInventoryLotsFromVault(this.plugin.app, this.inventoryLotsFilePath);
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
			placeholder: "Search inventory…",
		}) as HTMLInputElement;
		this.searchInput.addEventListener("input", () => this.renderOverviewBodies());

		const sortGroup = toolbar.createEl("div", { cls: "filter-group" });
		sortGroup.createEl("label", { text: "Sort: ", cls: "inventory-sort-label" });
		const sortSelect = sortGroup.createEl("select", { cls: "inventory-sort-select" }) as HTMLSelectElement;
		for (const mode of [
			{ value: "frequency", label: "Frequency" },
			{ value: "macro", label: "Macro group" },
			{ value: "upcoming", label: "Upcoming need" },
		] as const) {
			const opt = sortSelect.createEl("option", { value: mode.value, text: mode.label });
			if (mode.value === this.sortMode) opt.selected = true;
		}
		sortSelect.addEventListener("change", async () => {
			this.sortMode = sortSelect.value as InventorySortMode;
			await this.renderOverview();
		});

		const actions = toolbar.createEl("div", { cls: "toolbar-actions" });

		const importBtn = actions.createEl("button", { cls: "migrate-btn", text: "Import CSV" });
		importBtn.setAttribute("title", `Import lots from ${INVENTORY_CSV_IMPORT_PATH}`);
		importBtn.addEventListener("click", () => this.openMigrationModal());

		const addBtn = actions.createEl("button", { cls: "add-btn", text: "+ Add Lot" });
		addBtn.addEventListener("click", () => this.openAddModal());

		const refreshBtn = actions.createEl("button", { cls: "refresh-btn", text: "↻" });
		refreshBtn.addEventListener("click", () => this.refresh());
	}

	private async loadPlansForOverview(): Promise<Map<string, DayPlan | null>> {
		const map = new Map<string, DayPlan | null>();
		const anchor = toLocalDateString(new Date());
		const start = new Date(anchor + "T12:00:00");
		start.setDate(start.getDate() - 6);
		const end = new Date(anchor + "T12:00:00");
		end.setDate(end.getDate() + 6);
		const base = this.plugin.settings.mealsBasePath;

		for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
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

	private matchesSearch(text: string): boolean {
		const query = this.searchInput?.value.toLowerCase().trim() ?? "";
		if (!query) return true;
		return text.toLowerCase().includes(query);
	}

	private async renderOverview() {
		if (!this.overviewEl) return;
		this.overviewEl.empty();

		const plans = await this.loadPlansForOverview();
		const anchor = toLocalDateString(new Date());
		this.overview = buildInventoryOverview(
			this.lots,
			this.ingredients,
			this.ingredientServings,
			plans,
			anchor,
			this.sortMode,
			7
		);

		const inStockSection = this.overviewEl.createEl("div", { cls: "inventory-section inventory-in-stock-section" });
		inStockSection.createEl("h2", { text: "In stock" });
		const inStockWrapper = inStockSection.createEl("div", { cls: "inventory-table-wrapper" });
		const inStockTable = inStockWrapper.createEl("table", { cls: "inventory-table inventory-lots-table" });
		const inStockHead = inStockTable.createEl("thead").createEl("tr");
		for (const col of ["Ingredient", "Qty", ""]) {
			inStockHead.createEl("th", { text: col });
		}
		this.inStockBody = inStockTable.createEl("tbody");

		const missingSection = this.overviewEl.createEl("div", { cls: "inventory-section inventory-missing-section" });
		missingSection.createEl("h2", { text: "Missing — eaten or planned (7 days)" });
		const missingWrapper = missingSection.createEl("div", { cls: "inventory-table-wrapper" });
		const missingTable = missingWrapper.createEl("table", { cls: "inventory-table inventory-missing-table" });
		const missingHead = missingTable.createEl("thead").createEl("tr");
		for (const col of ["Ingredient", "Why", ""]) {
			missingHead.createEl("th", { text: col });
		}
		this.missingBody = missingTable.createEl("tbody");

		this.renderOverviewBodies();
	}

	private renderOverviewBodies() {
		if (!this.overview || !this.inStockBody || !this.missingBody) return;

		this.inStockBody.empty();
		const presentRows = this.overview.present.filter(row =>
			this.matchesSearch(row.ingredientName) ||
			this.matchesSearch(row.lot.ingredient_id) ||
			this.matchesSearch(row.lot.label)
		);

		if (presentRows.length === 0) {
			const emptyRow = this.inStockBody.createEl("tr", { cls: "empty-row" });
			const cell = emptyRow.createEl("td");
			cell.setAttribute("colspan", "3");
			cell.textContent =
				this.overview.present.length === 0
					? "Nothing in stock. Add a lot or import from CSV."
					: "No in-stock items match your search.";
		} else {
			for (const row of presentRows) {
				this.inStockBody.appendChild(this.createPresentRow(row));
			}
		}

		this.missingBody.empty();
		const missingRows = this.overview.missingCommon.filter(row =>
			this.matchesSearch(row.displayName) || this.matchesSearch(row.ingredientId)
		);

		if (missingRows.length === 0) {
			const emptyRow = this.missingBody.createEl("tr", { cls: "empty-row" });
			const cell = emptyRow.createEl("td");
			cell.setAttribute("colspan", "3");
			cell.textContent =
				this.overview.missingCommon.length === 0
					? "No missing common items."
					: "No missing items match your search.";
		} else {
			for (const row of missingRows) {
				this.missingBody.appendChild(this.createMissingRow(row));
			}
		}
	}

	private mountIngredientLink(
		parent: HTMLElement,
		ingredientId: string | undefined,
		displayName: string
	) {
		if (!ingredientId) {
			parent.createEl("span", { text: displayName });
			return;
		}

		const btn = parent.createEl("button", {
			cls: "diet-btn-chip diet-btn-chip-ingredient inventory-ingredient-link",
			text: displayName,
			attr: {
				type: "button",
				title: "Edit ingredient (⌘/Ctrl+click to open Ingredients view)",
			},
		});
		btn.addEventListener("click", (ev) => {
			if (ev.metaKey || ev.ctrlKey) {
				void this.plugin.openIngredientsFiltered(ingredientId);
				return;
			}
			void openIngredientEditModal(this.plugin, ingredientId, async () => {
				await this.loadIngredients();
				await this.renderOverview();
			});
		});
	}

	private mountRemindBadge(parent: HTMLElement, lot: InventoryLot) {
		const daysLeft = remindDaysLeft(lot.remind_on, toLocalDateString(new Date()));
		if (daysLeft === null) return;

		const badge = parent.createEl("span", {
			cls: `inventory-remind-badge${daysLeft < 0 ? " inventory-remind-overdue" : ""}`,
			attr: { title: `Remind on ${lot.remind_on}` },
		});
		setIcon(badge.createSpan({ cls: "inventory-remind-icon" }), "alarm-clock");
		badge.createSpan({ cls: "inventory-remind-label", text: formatRemindDaysLabel(daysLeft) });
	}

	private createPresentRow(row: InventoryPresentRow): HTMLTableRowElement {
		const lot = row.lot;
		const ingredient = this.ingredients.find(i => i.ingredient === lot.ingredient_id);
		const unitWarn = lotUnitNeedsFix(lot, this.ingredientServings, ingredient);
		const display = formatLotDisplayParts(lot, ingredient, this.ingredientServings);
		const tr = document.createElement("tr");
		tr.className = "inventory-row inventory-lot-row";
		if (unitWarn) tr.addClass("inventory-lot-unit-warn");

		const ingCell = tr.createEl("td", { cls: "ingredient-link-cell" });
		this.mountIngredientLink(
			ingCell,
			lot.ingredient_id || undefined,
			row.ingredientName || lot.label || "Unlinked"
		);

		const qtyCell = tr.createEl("td", { cls: "numeric-cell inventory-qty-cell" });
		qtyCell.createEl("div", { cls: "inventory-qty-primary", text: display.primary });
		if (display.secondary) {
			qtyCell.createEl("div", { cls: "inventory-qty-base", text: display.secondary });
		}
		if (unitWarn) {
			qtyCell.setAttribute("title", `Unrecognized unit "${lot.unit}" — edit lot or pick a log unit`);
		}

		const actionsCell = tr.createEl("td", { cls: "actions-cell inventory-lot-actions" });
		this.mountRemindBadge(actionsCell, lot);
		mountIconButton(actionsCell, {
			label: "Add to shopping list",
			icon: "shopping-cart",
			title: "Add to shopping list",
			onClick: () => {
				void this.plugin.addToShoppingList(lot.ingredient_id, { quantity: 1, unit: lot.unit });
			},
		});
		mountIconButton(actionsCell, {
			label: "Reconcile count",
			icon: "scale",
			title: "Reconcile — fix actual vs tracked count",
			onClick: () => this.openReconcileModal(lot),
		});
		mountIconButton(actionsCell, {
			label: "Edit lot",
			icon: "pencil",
			title: "Edit lot",
			onClick: () => this.openEditModal(lot),
		});
		mountDeleteButton(actionsCell, {
			label: "Delete lot",
			confirmMessage: `Delete lot "${lot.label || lot.ingredient_id}"?`,
			onDelete: async () => {
				await this.deleteLot(lot);
				new Notice("Deleted lot");
			},
		});

		if (!lot.ingredient_id) tr.addClass("unlinked-lot");
		return tr;
	}

	private createMissingRow(row: InventoryMissingRow): HTMLTableRowElement {
		const tr = document.createElement("tr");
		tr.className = "inventory-row inventory-missing-row";

		const nameCell = tr.createEl("td", { cls: "ingredient-link-cell" });
		this.mountIngredientLink(nameCell, row.ingredientId, row.displayName);
		tr.createEl("td", { cls: "inventory-missing-reason", text: missingReasonLabel(row.reason) });

		const actionsCell = tr.createEl("td", { cls: "actions-cell" });
		mountIconButton(actionsCell, {
			label: "Add to shopping list",
			icon: "shopping-cart",
			title: "Add to shopping list",
			onClick: () => {
				void this.plugin.addToShoppingList(row.ingredientId);
			},
		});
		mountIconButton(actionsCell, {
			label: "Add to inventory",
			icon: "refrigerator",
			title: "Add lot to inventory",
			onClick: () => this.openAddModal(row.ingredientId),
		});

		return tr;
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
				await this.renderOverview();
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
					await this.renderOverview();
					new Notice(`Updated ${updated.label}`);
				}
			}
		);
		modal.open();
	}

	private async deleteLot(lot: InventoryLot) {
		this.lots = this.lots.filter(l => l.id !== lot.id);
		await this.saveLots();
		await this.renderOverview();
	}

	private openReconcileModal(lot: InventoryLot) {
		const ingredient = this.ingredients.find(i => i.ingredient === lot.ingredient_id);
		const display = formatLotDisplayParts(lot, ingredient, this.ingredientServings);
		const name = ingredientLabel(this.ingredients, lot.ingredient_id);
		const modal = new ReconcileLotModal(
			this.plugin.app,
			lot,
			name,
			display.primary,
			async ({ actualQuantity, reason, logDate, logTime }) => {
				const result = reconcileLot({ lot, actualQuantity, reason });
				const index = this.lots.findIndex(l => l.id === lot.id);
				if (index >= 0) this.lots[index] = result.lot;
				await this.saveLots();

				if (result.consumedPart) {
					await appendLoggedSlotToDay(
						this.plugin.app,
						this.plugin.settings.mealsBasePath,
						logDate,
						"Inventory adjustment",
						logTime,
						{ type: "ingredient", name },
						[result.consumedPart]
					);
				}

				await this.renderOverview();
				if (reason === "consumed" && result.consumedPart) {
					new Notice(`Logged ${name} to ${logDate}`);
				} else if (reason === "discarded") {
					new Notice(`Marked ${name} as thrown away`);
				} else {
					new Notice(`Updated ${name} count`);
				}
			}
		);
		modal.open();
	}

	private openMigrationModal() {
		const modal = new MigrationModal(
			this.plugin.app,
			this.plugin,
			this.ingredients,
			async (newLots) => {
				this.lots.push(...newLots);
				await this.saveLots();
				await this.renderOverview();
				new Notice(`Migrated ${newLots.length} lots`);
			}
		);
		modal.open();
	}

	private async saveLots() {
		await saveInventoryLotsToVault(this.plugin.app, this.inventoryLotsFilePath, this.lots);
	}

	async refresh() {
		await this.loadData();
		await this.renderOverview();
		new Notice("Inventory refreshed");
	}

	destroy() {
		if (this.widgetEl) {
			this.widgetEl.remove();
		}
	}
}

interface ReconcileConfirm {
	actualQuantity: number;
	reason: ReconcileReason;
	logDate: string;
	logTime: string;
}

class ReconcileLotModal extends Modal {
	private reason: ReconcileReason = "consumed";
	private logFieldsEl: HTMLElement | null = null;
	private dateInput: HTMLInputElement | null = null;
	private timeInput: HTMLInputElement | null = null;

	constructor(
		app: any,
		private lot: InventoryLot,
		private displayName: string,
		private trackedDisplay: string,
		private onConfirm: (input: ReconcileConfirm) => Promise<void>
	) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("reconcile-lot-modal");
		contentEl.createEl("h2", { text: `Reconcile: ${this.displayName}` });
		contentEl.createEl("p", {
			cls: "reconcile-hint",
			text: `Tracked now: ${this.trackedDisplay}. Enter the real amount in stock.`,
		});

		const qtyGroup = contentEl.createEl("div", { cls: "input-group" });
		qtyGroup.createEl("label", { text: `Actual quantity (${this.lot.unit})` });
		const qtyInput = qtyGroup.createEl("input", { type: "number" }) as HTMLInputElement;
		qtyInput.step = "0.01";
		qtyInput.min = "0";
		qtyInput.value = String(this.lot.quantity ?? 0);

		const reasonGroup = contentEl.createEl("div", { cls: "input-group" });
		reasonGroup.createEl("label", { text: "What happened to the difference?" });
		const reasons: { id: ReconcileReason; label: string }[] = [
			{ id: "consumed", label: "Eaten but not logged — log it to a day" },
			{ id: "discarded", label: "Thrown away — don't log it" },
			{ id: "correction", label: "Just a miscount — fix the number only" },
		];
		for (const r of reasons) {
			const row = reasonGroup.createEl("label", { cls: "reconcile-reason-row" });
			const radio = row.createEl("input", { type: "radio", attr: { name: "reconcile-reason" } }) as HTMLInputElement;
			radio.checked = this.reason === r.id;
			radio.addEventListener("change", () => {
				if (radio.checked) {
					this.reason = r.id;
					this.syncLogFields();
				}
			});
			row.createSpan({ text: ` ${r.label}` });
		}

		this.logFieldsEl = contentEl.createEl("div", { cls: "reconcile-log-fields" });
		const dateGroup = this.logFieldsEl.createEl("div", { cls: "input-group" });
		dateGroup.createEl("label", { text: "Log to day" });
		this.dateInput = dateGroup.createEl("input", { type: "date" }) as HTMLInputElement;
		this.dateInput.value = toLocalDateString(new Date());
		const timeGroup = this.logFieldsEl.createEl("div", { cls: "input-group" });
		timeGroup.createEl("label", { text: "Time" });
		this.timeInput = timeGroup.createEl("input", { type: "time" }) as HTMLInputElement;
		this.timeInput.value = formatLocalTimeHHmm();
		this.syncLogFields();

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		actions.createEl("button", { cls: "mod-cta", text: "Apply" }).addEventListener("click", async () => {
			const actualQuantity = parseFloat(qtyInput.value);
			if (Number.isNaN(actualQuantity) || actualQuantity < 0) {
				new Notice("Enter a valid quantity");
				return;
			}
			await this.onConfirm({
				actualQuantity,
				reason: this.reason,
				logDate: this.dateInput?.value || toLocalDateString(new Date()),
				logTime: this.timeInput?.value || formatLocalTimeHHmm(),
			});
			this.close();
		});
		actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
	}

	private syncLogFields() {
		if (!this.logFieldsEl) return;
		this.logFieldsEl.toggleClass("hidden", this.reason !== "consumed");
	}

	onClose() {
		this.contentEl.empty();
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
				text: `${getIngredientDisplayName(ing)} (${ing.unit})`,
			});
		});
		if (this.lot?.ingredient_id) {
			ingSelect.value = this.lot.ingredient_id;
		} else if (this.preselectedIngredientId) {
			ingSelect.value = this.preselectedIngredientId;
		}

		const row1 = form.createEl("div", { cls: "form-row two-col" });

		const qtyGroup = row1.createEl("div", { cls: "input-group" });
		qtyGroup.createEl("label", { text: "Quantity" });
		const qtyInput = qtyGroup.createEl("input", { type: "number" }) as HTMLInputElement;
		qtyInput.step = "0.01";
		qtyInput.value = this.lot?.quantity != null ? String(this.lot.quantity) : "";

		const unitGroup = row1.createEl("div", { cls: "input-group" });
		unitGroup.createEl("label", { text: "Unit" });
		const unitSelect = unitGroup.createEl("select", { cls: "part-unit-select" }) as HTMLSelectElement;
		let selectedUnit = this.lot?.unit || "";

		const syncUnitsForIngredient = () => {
			const ingredient = this.ingredients.find(i => i.ingredient === ingSelect.value);
			selectedUnit = this.populateUnitSelect(unitSelect, ingredient, selectedUnit);
			if (!labelInput.value.trim() && ingredient) {
				labelInput.value = getIngredientDisplayName(ingredient);
			}
		};

		syncUnitsForIngredient();
		ingSelect.addEventListener("change", () => {
			selectedUnit = "";
			syncUnitsForIngredient();
		});
		unitSelect.addEventListener("change", () => {
			selectedUnit = unitSelect.value;
		});

		const remindGroup = form.createEl("div", { cls: "input-group full-width" });
		remindGroup.createEl("label", { text: "Remind on (optional)" });
		const remindInput = remindGroup.createEl("input", { type: "date" }) as HTMLInputElement;
		remindInput.value = this.lot?.remind_on || "";

		const notesGroup = form.createEl("div", { cls: "input-group full-width" });
		notesGroup.createEl("label", { text: "Notes" });
		const notesInput = notesGroup.createEl("textarea") as HTMLTextAreaElement;
		notesInput.value = this.lot?.notes || "";
		notesInput.rows = 2;

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		const saveBtn = actions.createEl("button", { cls: "mod-cta", text: "Save" });
		saveBtn.addEventListener("click", async () => {
			if (!ingSelect.value) {
				new Notice("Ingredient is required");
				return;
			}

			const lot: InventoryLot = {
				id: this.lot?.id || generateLotId(),
				ingredient_id: ingSelect.value,
				label: labelInput.value.trim() || ingredientLabel(this.ingredients, ingSelect.value),
				state: "closed",
				quantity: qtyInput.value ? parseFloat(qtyInput.value) : null,
				unit: unitSelect.value.trim(),
				expiry_date: "",
				opened_date: "",
				days_after_open: null,
				pack_size: null,
				skip_use_first: false,
				notes: notesInput.value,
				remind_on: remindInput.value,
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
			const file = this.plugin.app.vault.getAbstractFileByPath(INVENTORY_CSV_IMPORT_PATH);
			if (!file) {
				contentEl.createEl("p", { text: `No ${INVENTORY_CSV_IMPORT_PATH} found.` });
				return;
			}

			const content = await this.plugin.app.vault.cachedRead(file as any);
			const items = parseInventoryCSV(content);
			this.suggestions = migrateInventoryToLots(items, this.ingredients);

			contentEl.createEl("p", {
				text: `Found ${items.length} legacy items. Review suggested ingredient links below.`,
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
						text: getIngredientDisplayName(ing),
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
