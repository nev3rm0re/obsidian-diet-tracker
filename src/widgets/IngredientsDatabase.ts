import { Modal, Notice } from "obsidian";
import type { WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { VIEW_TYPE_INVENTORY } from "../diet-tracker-nav";
import { parseIngredientsCSV, formatIngredientsCSV, type Ingredient } from "@diet-tracker/core";
import {
	formatIngredientServingsCSV,
	parseIngredientServingsCSV,
	type IngredientServingRow,
} from "@diet-tracker/core";
import { migrateLegacyServings } from "@diet-tracker/core";
import { getIngredientNutritionBase } from "@diet-tracker/core";
import {
	getIngredientDisplayName,
	getIngredientSubtitle,
	ingredientIdFromDisplayName,
} from "@diet-tracker/core";
import { mountDeleteButton, mountIconButton } from "../ui/diet-actions";
import {
	legacyUnitString,
	normalizeMacrosToStandardBase,
	NUTRITION_STANDARD_AMOUNT,
	type BaseUnit,
	type MacroValues,
} from "@diet-tracker/core";
import { checkMacroCalories, parseOptionalMacroInput } from "@diet-tracker/core";
import {
	applyIngredientFormSave,
	buildCustomServingRow,
	buildIngredientFormPayload,
	parseServingIdInput,
	wantsAddCustomServing,
	type IngredientFormPayload,
} from "@diet-tracker/core";

function formatNumber(value: number | null): string {
	if (value === null) return "—";
	return value.toFixed(1);
}

export type { IngredientFormPayload };

export class IngredientsDatabase {
	private container: HTMLElement;
	private plugin: DietTrackerPlugin;
	private widgetEl: HTMLElement | null = null;
	private ingredients: Ingredient[] = [];
	private ingredientServings: IngredientServingRow[] = [];
	private tableBody: HTMLElement | null = null;
	private searchInput: HTMLInputElement | null = null;
	private filteredIngredients: Ingredient[] = [];

	constructor(
		container: HTMLElement,
		plugin: DietTrackerPlugin,
		private leaf: WorkspaceLeaf
	) {
		this.container = container;
		this.plugin = plugin;
	}

	private get ingredientsFilePath(): string {
		return this.plugin.settings.ingredientsFilePath;
	}

	private get ingredientServingsFilePath(): string {
		return this.plugin.settings.ingredientServingsFilePath;
	}

	async render() {
		this.widgetEl = this.container.createEl("div", { cls: "ingredients-database" });

		await this.loadData();
		this.filteredIngredients = [...this.ingredients];

		this.renderToolbar();
		this.renderTable();
		this.applyPendingSearch();
	}

	private async loadData() {
		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.ingredientsFilePath);
			if (file && "read" in this.plugin.app.vault) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.ingredients = parseIngredientsCSV(content);
			}
		} catch {
			this.ingredients = [];
		}

		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.ingredientServingsFilePath);
			let rows: IngredientServingRow[] = [];
			if (file && "read" in this.plugin.app.vault) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				rows = parseIngredientServingsCSV(content);
			}

			const migrated = migrateLegacyServings(this.ingredients, rows);
			this.ingredientServings = migrated.rows;
			if (migrated.changed) {
				await this.saveIngredientServings();
			}
		} catch {
			this.ingredientServings = migrateLegacyServings(this.ingredients, []).rows;
		}
	}

	private renderToolbar() {
		if (!this.widgetEl) return;

		const toolbar = this.widgetEl.createEl("div", { cls: "ingredients-toolbar" });

		const searchGroup = toolbar.createEl("div", { cls: "search-group" });
		this.searchInput = searchGroup.createEl("input", {
			type: "text",
			cls: "search-input",
			placeholder: "Search by name, id, or notes…",
		}) as HTMLInputElement;

		this.searchInput.addEventListener("input", () => this.filterIngredients());

		const actions = toolbar.createEl("div", { cls: "toolbar-actions" });

		const addBtn = actions.createEl("button", { cls: "add-btn", text: "+ Add Ingredient" });
		addBtn.addEventListener("click", () => this.openFormModal("add"));

		const refreshBtn = actions.createEl("button", { cls: "refresh-btn", text: "↻" });
		refreshBtn.setAttribute("title", "Refresh");
		refreshBtn.addEventListener("click", () => this.refresh());
	}

	private filterIngredients() {
		const query = this.searchInput?.value.toLowerCase() || "";

		if (!query) {
			this.filteredIngredients = [...this.ingredients];
		} else {
			this.filteredIngredients = this.ingredients.filter(ing => {
				const display = getIngredientDisplayName(ing).toLowerCase();
				return (
					display.includes(query) ||
					ing.ingredient.toLowerCase().includes(query) ||
					(ing.display_name?.toLowerCase().includes(query) ?? false) ||
					ing.notes.toLowerCase().includes(query)
				);
			});
		}

		this.renderTableBody();
	}

	applyPendingSearch() {
		const query = this.plugin.takePendingIngredientsSearch();
		if (!query || !this.searchInput) return;
		this.searchInput.value = query;
		this.filterIngredients();
	}

	private renderTable() {
		if (!this.widgetEl) return;

		const tableWrapper = this.widgetEl.createEl("div", { cls: "ingredients-table-wrapper" });
		const table = tableWrapper.createEl("table", { cls: "ingredients-table ingredients-table-readonly" });

		const thead = table.createEl("thead");
		const headerRow = thead.createEl("tr");

		const columns = [
			{ key: "name", label: "Name", width: "220px" },
			{ key: "kcal", label: "kcal", width: "70px" },
			{ key: "protein_g", label: "Protein", width: "70px" },
			{ key: "fat_g", label: "Fat", width: "70px" },
			{ key: "carbs_g", label: "Carbs", width: "70px" },
			{ key: "fiber_g", label: "Fiber", width: "70px" },
			{ key: "abv_pct", label: "ABV%", width: "60px" },
			{ key: "notes", label: "Notes", width: "auto" },
			{ key: "actions", label: "", width: "148px" },
		];

		columns.forEach(col => {
			const th = headerRow.createEl("th", { text: col.label });
			if (col.width !== "auto") {
				th.style.width = col.width;
				th.style.minWidth = col.width;
			}
		});

		this.tableBody = table.createEl("tbody");
		this.renderTableBody();
	}

	private renderTableBody() {
		if (!this.tableBody) return;
		this.tableBody.empty();

		if (this.filteredIngredients.length === 0) {
			const emptyRow = this.tableBody.createEl("tr", { cls: "empty-row" });
			const emptyCell = emptyRow.createEl("td");
			emptyCell.setAttribute("colspan", "9");
			emptyCell.textContent = this.searchInput?.value
				? "No ingredients match your search"
				: "No ingredients yet. Click '+ Add Ingredient' to get started.";
			return;
		}

		for (const ingredient of this.filteredIngredients) {
			this.tableBody.appendChild(this.createIngredientRow(ingredient));
		}
	}

	private createIngredientRow(ingredient: Ingredient): HTMLTableRowElement {
		const row = document.createElement("tr");
		row.className = "ingredient-row";

		const nameCell = row.createEl("td", { cls: "ingredient-name-cell" });
		const nameBlock = nameCell.createEl("div", { cls: "ingredient-name-block" });
		nameBlock.createEl("span", {
			cls: "ingredient-display-name",
			text: getIngredientDisplayName(ingredient),
		});
		nameBlock.createEl("span", {
			cls: "ingredient-id-hint",
			text: getIngredientSubtitle(ingredient),
		});

		const addMacroCell = (value: number | null) => {
			const td = row.createEl("td", { cls: "readonly-macro-cell numeric-cell" });
			td.textContent = formatNumber(value);
		};

		addMacroCell(ingredient.kcal);
		addMacroCell(ingredient.protein_g);
		addMacroCell(ingredient.fat_g);
		addMacroCell(ingredient.carbs_g);
		addMacroCell(ingredient.fiber_g);

		const abvCell = row.createEl("td", { cls: "readonly-macro-cell numeric-cell" });
		const isMl = getIngredientNutritionBase(ingredient) === "ml";
		abvCell.textContent = isMl && ingredient.abv_pct != null
			? `${ingredient.abv_pct}%`
			: "—";

		const notesCell = row.createEl("td", { cls: "notes-cell" });
		const notesContent = notesCell.createEl("div", { cls: "notes-content" });
		if (ingredient.notes) {
			const truncated = ingredient.notes.length > 50
				? ingredient.notes.substring(0, 50) + "…"
				: ingredient.notes;
			notesContent.textContent = truncated;
			if (ingredient.notes.length > 50) {
				notesContent.addClass("has-more");
				notesContent.setAttribute("title", ingredient.notes);
			}
		} else {
			notesContent.textContent = "—";
			notesContent.addClass("empty-notes");
		}

		const actionsCell = row.createEl("td", { cls: "actions-cell" });
		const actionGroup = actionsCell.createEl("div", { cls: "ingredient-row-actions" });

		mountIconButton(actionGroup, {
			label: "Add to inventory",
			icon: "refrigerator",
			onClick: () => void this.addToInventory(ingredient),
		});

		mountIconButton(actionGroup, {
			label: "Edit ingredient",
			icon: "pencil",
			onClick: () => this.openFormModal("edit", ingredient),
		});

		mountIconButton(actionGroup, {
			label: "Edit log units / servings",
			icon: "ruler",
			onClick: () => this.openServingsModal(ingredient),
		});

		mountDeleteButton(actionGroup, {
			label: "Delete ingredient",
			confirmMessage: `Delete "${getIngredientDisplayName(ingredient)}"? This cannot be undone.`,
			onDelete: async () => {
				await this.deleteIngredient(ingredient);
				new Notice(`Deleted ${getIngredientDisplayName(ingredient)}`);
			},
		});

		row.addEventListener("dblclick", () => this.openFormModal("edit", ingredient));

		return row;
	}

	private async addToInventory(ingredient: Ingredient) {
		this.plugin.setPendingInventoryAdd(ingredient.ingredient);
		await this.plugin.navigateToView(VIEW_TYPE_INVENTORY, this.leaf);
	}

	private openFormModal(mode: "add" | "edit", ingredient?: Ingredient) {
		const modal = new IngredientFormModal(
			this.plugin.app,
			mode,
			ingredient,
			ingredient ? () => this.openServingsModal(ingredient) : undefined,
			async payload => {
				if (mode === "add") {
					if (this.ingredients.some(i => i.ingredient === payload.ingredient.ingredient)) {
						new Notice(`Ingredient id "${payload.ingredient.ingredient}" already exists`);
						return;
					}
				} else {
					const index = this.ingredients.findIndex(
						i => i.ingredient === payload.ingredient.ingredient
					);
					if (index === -1) return;
				}

				const applied = applyIngredientFormSave(
					this.ingredients,
					this.ingredientServings,
					mode,
					payload
				);
				this.ingredients = applied.ingredients.sort((a, b) =>
					getIngredientDisplayName(a).localeCompare(getIngredientDisplayName(b))
				);
				this.ingredientServings = applied.servings;

				if (applied.shouldSaveServings) {
					await this.saveIngredientServings();
				}
				await this.saveIngredients();
				this.filterIngredients();
				new Notice(
					mode === "add"
						? `Added ${getIngredientDisplayName(payload.ingredient)}`
						: `Updated ${getIngredientDisplayName(payload.ingredient)}`
				);
			}
		);
		modal.open();
	}

	private openServingsModal(ingredient: Ingredient) {
		const modal = new ServingsEditorModal(
			this.plugin.app,
			ingredient,
			this.ingredientServings.filter(r => r.ingredient === ingredient.ingredient),
			async (updatedRows, defaultServingId) => {
				this.ingredientServings = this.ingredientServings.filter(
					r => r.ingredient !== ingredient.ingredient
				);
				this.ingredientServings.push(...updatedRows);

				const idx = this.ingredients.findIndex(i => i.ingredient === ingredient.ingredient);
				if (idx !== -1) {
					this.ingredients[idx].default_serving_id = defaultServingId;
				}

				await this.saveIngredientServings();
				await this.saveIngredients();
				this.filterIngredients();
				new Notice(`Updated servings for ${getIngredientDisplayName(ingredient)}`);
			}
		);
		modal.open();
	}

	private async deleteIngredient(ingredient: Ingredient) {
		this.ingredients = this.ingredients.filter(i => i.ingredient !== ingredient.ingredient);
		this.ingredientServings = this.ingredientServings.filter(
			r => r.ingredient !== ingredient.ingredient
		);
		await this.saveIngredients();
		await this.saveIngredientServings();
		this.filterIngredients();
	}

	private async saveIngredients() {
		const csvContent = formatIngredientsCSV(this.ingredients);
		const file = this.plugin.app.vault.getAbstractFileByPath(this.ingredientsFilePath);
		if (file) {
			await this.plugin.app.vault.modify(file as any, csvContent);
		} else {
			await this.ensureDirectoryExists(this.ingredientsFilePath);
			await this.plugin.app.vault.create(this.ingredientsFilePath, csvContent);
		}
	}

	private async saveIngredientServings() {
		const csvContent = formatIngredientServingsCSV(this.ingredientServings);
		const file = this.plugin.app.vault.getAbstractFileByPath(this.ingredientServingsFilePath);
		if (file) {
			await this.plugin.app.vault.modify(file as any, csvContent);
		} else {
			await this.ensureDirectoryExists(this.ingredientServingsFilePath);
			await this.plugin.app.vault.create(this.ingredientServingsFilePath, csvContent);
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
		this.filterIngredients();
		new Notice("Ingredients refreshed");
	}

	destroy() {
		if (this.widgetEl) {
			this.widgetEl.remove();
		}
	}
}

export class IngredientFormModal extends Modal {
	private mode: "add" | "edit";
	private existing: Ingredient | undefined;
	private initialDisplayName: string | undefined;
	private onManageLogUnits: (() => void) | undefined;
	private onSave: (payload: IngredientFormPayload) => Promise<void>;

	constructor(
		app: any,
		mode: "add" | "edit",
		existing: Ingredient | undefined,
		onManageLogUnits: (() => void) | undefined,
		onSave: (payload: IngredientFormPayload) => Promise<void>,
		initialDisplayName?: string
	) {
		super(app);
		this.mode = mode;
		this.existing = existing;
		this.initialDisplayName = initialDisplayName;
		this.onManageLogUnits = onManageLogUnits;
		this.onSave = onSave;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("ingredient-form-modal");

		const isEdit = this.mode === "edit";
		contentEl.createEl("h2", {
			text: isEdit
				? `Edit: ${getIngredientDisplayName(this.existing!)}`
				: "Add New Ingredient",
		});

		if (isEdit) {
			contentEl.createEl("p", {
				cls: "setting-item-description ingredient-id-readonly",
				text: `Id: ${this.existing!.ingredient} (fixed — used in meal logs)`,
			});
		} else {
			contentEl.createEl("p", {
				cls: "setting-item-description",
				text: "Enter label macros for the reference amount below — they are stored normalized to per 100 g or 100 ml. Add custom log units (can, pouch) via Log units after saving.",
			});
		}

		const form = contentEl.createEl("div", { cls: "add-ingredient-form" });

		const displayGroup = form.createEl("div", { cls: "input-group full-width display-name-group" });
		displayGroup.createEl("label", { text: "Display name *" });
		const displayInput = displayGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		displayInput.placeholder = "e.g., Dorada Beer";
		if (isEdit) {
			displayInput.value = getIngredientDisplayName(this.existing!);
		} else if (this.initialDisplayName) {
			displayInput.value = this.initialDisplayName;
		}

		const idPreviewLabel = displayGroup.createEl("span", {
			cls: "input-hint id-preview-hint",
		});

		const updateIdPreview = () => {
			if (isEdit) {
				idPreviewLabel.addClass("hidden");
				return;
			}
			idPreviewLabel.removeClass("hidden");
			const id = ingredientIdFromDisplayName(displayInput.value);
			idPreviewLabel.setText(id ? `Database id: ${id}` : "Database id: (from display name)");
		};
		displayInput.addEventListener("input", updateIdPreview);
		updateIdPreview();

		const baseRow = form.createEl("div", { cls: "form-row macros-ref-row" });

		const refGroup = baseRow.createEl("div", { cls: "input-group input-group-compact macro-per-group" });
		const refLabel = refGroup.createEl("label", { cls: "macro-per-label", text: "Macros are per" });
		const refInline = refGroup.createEl("div", { cls: "macro-ref-inline" });
		const refInput = refInline.createEl("input", {
			type: "number",
			cls: "macro-ref-amount-input",
		}) as HTMLInputElement;
		refInput.value = String(
			isEdit && this.existing
				? this.existing.nutrition_per ?? NUTRITION_STANDARD_AMOUNT
				: NUTRITION_STANDARD_AMOUNT
		);
		refInput.min = "0.1";
		refInput.step = "any";
		const baseSelect = refInline.createEl("select", { cls: "macro-ref-base-select" }) as HTMLSelectElement;
		baseSelect.createEl("option", { value: "g", text: "g" });
		baseSelect.createEl("option", { value: "ml", text: "ml" });
		baseSelect.value = isEdit && this.existing
			? getIngredientNutritionBase(this.existing)
			: "g";

		const abvGroup = baseRow.createEl("div", { cls: "input-group input-group-compact abv-group hidden" });
		abvGroup.createEl("label", { text: "ABV %" });
		const abvInline = abvGroup.createEl("div", { cls: "macro-ref-inline" });
		const abvInput = abvInline.createEl("input", {
			type: "number",
			cls: "macro-input-compact",
		}) as HTMLInputElement;
		abvInput.step = "0.1";
		abvInput.min = "0";
		abvInput.max = "100";
		abvInline.createEl("span", { cls: "macro-ref-unit", text: "% vol" });

		const macrosRow = form.createEl("div", { cls: "form-row macros-row macros-inline-row" });
		const kcalInput = this.addMacroField(macrosRow, "kcal", "kcal");
		const proteinInput = this.addMacroField(macrosRow, "P (g)", "protein");
		const fatInput = this.addMacroField(macrosRow, "F (g)", "fat");
		const carbsInput = this.addMacroField(macrosRow, "C (g)", "carbs");
		const fiberInput = this.addMacroField(macrosRow, "Fib (g)", "fiber");

		if (isEdit && this.existing) {
			kcalInput.value = this.existing.kcal != null ? String(this.existing.kcal) : "";
			proteinInput.value = this.existing.protein_g != null ? String(this.existing.protein_g) : "";
			fatInput.value = this.existing.fat_g != null ? String(this.existing.fat_g) : "";
			carbsInput.value = this.existing.carbs_g != null ? String(this.existing.carbs_g) : "";
			fiberInput.value = this.existing.fiber_g != null ? String(this.existing.fiber_g) : "";
			abvInput.value = this.existing.abv_pct != null ? String(this.existing.abv_pct) : "";
		}

		let servingCheckbox: HTMLInputElement | null = null;
		let servingIdInput: HTMLInputElement | null = null;
		let servingLabelInput: HTMLInputElement | null = null;
		let servingAmountInput: HTMLInputElement | null = null;

		if (isEdit && this.onManageLogUnits) {
			const logUnitsGroup = form.createEl("div", { cls: "input-group full-width log-units-manage" });
			logUnitsGroup.createEl("p", {
				cls: "setting-item-description",
				text: "Custom log units (can, bottle, slice…) are managed separately from macros.",
			});
			const manageBtn = logUnitsGroup.createEl("button", {
				text: "Manage log units…",
				cls: "mod-button log-units-manage-btn",
				attr: { type: "button" },
			});
			manageBtn.addEventListener("click", () => {
				this.close();
				this.onManageLogUnits!();
			});
		} else if (!isEdit) {
			const servingSection = form.createEl("div", { cls: "input-group full-width serving-section" });
			const servingToggle = servingSection.createEl("label", { cls: "checkbox-label" });
			servingCheckbox = servingToggle.createEl("input", { type: "checkbox" }) as HTMLInputElement;
			servingToggle.createSpan({ text: " Add custom default log unit (can, pouch, glass…)" });
			const servingFields = servingSection.createEl("div", { cls: "serving-fields hidden" });

			const servingRow = servingFields.createEl("div", { cls: "form-row" });
			const servingIdGroup = servingRow.createEl("div", { cls: "input-group" });
			servingIdGroup.createEl("label", { text: "Serving id" });
			servingIdInput = servingIdGroup.createEl("input", { type: "text" }) as HTMLInputElement;
			servingIdInput.placeholder = "e.g., small_can";

			const servingLabelGroup = servingRow.createEl("div", { cls: "input-group" });
			servingLabelGroup.createEl("label", { text: "Label" });
			servingLabelInput = servingLabelGroup.createEl("input", { type: "text" }) as HTMLInputElement;
			servingLabelInput.placeholder = "e.g., Small can (250 ml)";

			const servingAmountGroup = servingRow.createEl("div", { cls: "input-group" });
			servingAmountGroup.createEl("label", { text: "Amount" });
			servingAmountInput = servingAmountGroup.createEl("input", { type: "number" }) as HTMLInputElement;
			servingAmountInput.step = "any";
			servingAmountInput.placeholder = "Same as macros reference";

			servingCheckbox.addEventListener("change", () => {
				servingFields.toggleClass("hidden", !servingCheckbox!.checked);
			});
		}

		const previewGroup = form.createEl("div", {
			cls: `input-group full-width normalized-preview${isEdit ? " hidden" : ""}`,
		});
		const previewEl = previewGroup.createEl("span", { cls: "input-hint", text: "" });

		const notesGroup = form.createEl("div", { cls: "input-group full-width" });
		notesGroup.createEl("label", { text: "Notes" });
		const notesInput = notesGroup.createEl("textarea") as HTMLTextAreaElement;
		notesInput.rows = 3;
		if (isEdit) notesInput.value = this.existing!.notes;

		const macroWarningEl = form.createEl("div", { cls: "macro-calorie-warning hidden" });

		const updateAbvVisibility = () => {
			abvGroup.toggleClass("hidden", baseSelect.value !== "ml");
		};
		baseSelect.addEventListener("change", () => {
			updateAbvVisibility();
			updatePreview();
		});
		updateAbvVisibility();

		const updatePreview = () => {
			if (isEdit) return;
			const refAmount = parseFloat(refInput.value);
			const kcal = parseOptionalMacroInput(kcalInput.value);
			const protein_g = parseOptionalMacroInput(proteinInput.value);
			const fat_g = parseOptionalMacroInput(fatInput.value);
			const carbs_g = parseOptionalMacroInput(carbsInput.value);
			const fiber_g = parseOptionalMacroInput(fiberInput.value);
			const raw: MacroValues = { kcal, protein_g, fat_g, carbs_g, fiber_g };

			if (!refAmount || refAmount <= 0) {
				previewEl.setText("");
				return;
			}
			const base = baseSelect.value as BaseUnit;
			try {
				const normalized = normalizeMacrosToStandardBase(raw, refAmount);
				const parts: string[] = [];
				if (normalized.kcal !== null) parts.push(`${normalized.kcal.toFixed(1)} kcal`);
				if (normalized.protein_g !== null) parts.push(`${normalized.protein_g.toFixed(1)} P`);
				if (normalized.fat_g !== null) parts.push(`${normalized.fat_g.toFixed(1)} F`);
				if (normalized.carbs_g !== null) parts.push(`${normalized.carbs_g.toFixed(1)} C`);
				previewEl.setText(
					parts.length > 0
						? `Stored as per 100 ${base}: ${parts.join(" · ")}`
						: ""
				);
			} catch {
				previewEl.setText("");
			}
		};

		const validateMacros = () => {
			const kcal = parseOptionalMacroInput(kcalInput.value);
			const protein_g = parseOptionalMacroInput(proteinInput.value);
			const fat_g = parseOptionalMacroInput(fatInput.value);
			const carbs_g = parseOptionalMacroInput(carbsInput.value);
			const check = checkMacroCalories({ kcal, protein_g, fat_g, carbs_g });
			if (check.message) {
				macroWarningEl.removeClass("hidden");
				macroWarningEl.setText(check.message);
			} else {
				macroWarningEl.addClass("hidden");
				macroWarningEl.empty();
			}
		};
		for (const input of [kcalInput, proteinInput, fatInput, carbsInput]) {
			input.addEventListener("input", validateMacros);
		}
		if (!isEdit) {
			for (const input of [refInput, kcalInput, proteinInput, fatInput, carbsInput, fiberInput]) {
				input.addEventListener("input", updatePreview);
			}
			updatePreview();
		}

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		const saveBtn = actions.createEl("button", {
			cls: "mod-cta",
			text: isEdit ? "Save changes" : "Add Ingredient",
		});
		saveBtn.addEventListener("click", async () => {
			await this.handleSave({
				displayInput,
				baseSelect,
				refInput,
				kcalInput,
				proteinInput,
				fatInput,
				carbsInput,
				fiberInput,
				abvInput,
				notesInput,
				servingCheckbox,
				servingIdInput,
				servingLabelInput,
				servingAmountInput,
			});
		});
		actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
	}

	private addMacroField(row: HTMLElement, label: string, _key: string): HTMLInputElement {
		const group = row.createEl("div", { cls: "input-group input-group-compact" });
		group.createEl("label", { text: label });
		const input = group.createEl("input", { type: "number", cls: "macro-input-compact" }) as HTMLInputElement;
		input.step = "0.1";
		return input;
	}

	private async handleSave(fields: {
		displayInput: HTMLInputElement;
		baseSelect: HTMLSelectElement;
		refInput: HTMLInputElement;
		kcalInput: HTMLInputElement;
		proteinInput: HTMLInputElement;
		fatInput: HTMLInputElement;
		carbsInput: HTMLInputElement;
		fiberInput: HTMLInputElement;
		abvInput: HTMLInputElement;
		notesInput: HTMLTextAreaElement;
		servingCheckbox: HTMLInputElement | null;
		servingIdInput: HTMLInputElement | null;
		servingLabelInput: HTMLInputElement | null;
		servingAmountInput: HTMLInputElement | null;
	}) {
		const parseMacro = (input: HTMLInputElement): number | null =>
			input.value ? parseFloat(input.value) : null;

		const abvRaw = fields.abvInput.value.trim();
		const servingAmountRaw = fields.servingAmountInput?.value.trim() ?? "";
		const parsedServingAmount = servingAmountRaw ? parseFloat(servingAmountRaw) : NaN;

		const result = buildIngredientFormPayload(this.mode, this.existing, {
			displayName: fields.displayInput.value,
			nutritionBase: fields.baseSelect.value as BaseUnit,
			referenceAmount: parseFloat(fields.refInput.value),
			kcal: parseMacro(fields.kcalInput),
			protein_g: parseMacro(fields.proteinInput),
			fat_g: parseMacro(fields.fatInput),
			carbs_g: parseMacro(fields.carbsInput),
			fiber_g: parseMacro(fields.fiberInput),
			abv_pct:
				fields.baseSelect.value === "ml" && abvRaw !== "" ? parseFloat(abvRaw) : null,
			notes: fields.notesInput.value,
			addCustomServing: wantsAddCustomServing({
				checkboxChecked: fields.servingCheckbox?.checked ?? false,
				servingId: fields.servingIdInput?.value ?? "",
			}),
			servingId: fields.servingIdInput?.value,
			servingLabel: fields.servingLabelInput?.value,
			servingAmount: Number.isFinite(parsedServingAmount) ? parsedServingAmount : undefined,
		});

		if (!result.ok) {
			new Notice(result.error);
			return;
		}

		await this.onSave(result.payload);
		this.close();
	}

	onClose() {
		this.contentEl.empty();
	}
}

class ServingsEditorModal extends Modal {
	private ingredient: Ingredient;
	private rows: IngredientServingRow[];
	private selectedDefaultId: string;
	private onSave: (rows: IngredientServingRow[], defaultServingId: string) => Promise<void>;

	constructor(
		app: any,
		ingredient: Ingredient,
		rows: IngredientServingRow[],
		onSave: (rows: IngredientServingRow[], defaultServingId: string) => Promise<void>
	) {
		super(app);
		this.ingredient = ingredient;
		this.rows = rows.map(r => ({ ...r }));
		const base = getIngredientNutritionBase(ingredient);
		const defaultRow = this.rows.find(r => r.is_default);
		this.selectedDefaultId =
			ingredient.default_serving_id === "g" || ingredient.default_serving_id === "ml"
				? ingredient.default_serving_id
				: defaultRow?.serving_id ?? ingredient.default_serving_id ?? base;
		this.onSave = onSave;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("servings-editor-modal");

		const base = getIngredientNutritionBase(this.ingredient);
		contentEl.createEl("h2", {
			text: `Log units — ${getIngredientDisplayName(this.ingredient)}`,
		});
		contentEl.createEl("p", {
			cls: "setting-item-description",
			text: `Built-in ${base} is always available. Add custom units (can, pouch, glass) as multiples of ${base}. Click Save to persist changes.`,
		});

		const list = contentEl.createEl("div", { cls: "servings-list" });

		const renderList = () => {
			list.empty();

			const builtinRow = list.createEl("div", { cls: "serving-row serving-row-global" });
			const builtinRadio = builtinRow.createEl("input", {
				type: "radio",
				attr: { name: "default-serving" },
			}) as HTMLInputElement;
			builtinRadio.checked = this.selectedDefaultId === base;
			builtinRadio.addEventListener("change", () => {
				if (builtinRadio.checked) {
					this.selectedDefaultId = base;
					for (const r of this.rows) r.is_default = false;
				}
			});
			builtinRow.createEl("span", { cls: "serving-label", text: `${base} (built-in)` });
			builtinRow.createEl("span", { cls: "serving-meta", text: "always available" });

			for (const row of this.rows) {
				const rowEl = list.createEl("div", { cls: "serving-row" });

				const defaultRadio = rowEl.createEl("input", {
					type: "radio",
					attr: { name: "default-serving" },
				}) as HTMLInputElement;
				defaultRadio.checked = this.selectedDefaultId === row.serving_id;
				defaultRadio.addEventListener("change", () => {
					if (defaultRadio.checked) {
						this.selectedDefaultId = row.serving_id;
						for (const r of this.rows) r.is_default = false;
						row.is_default = true;
					}
				});

				rowEl.createEl("span", { cls: "serving-label", text: row.label });
				rowEl.createEl("span", { cls: "serving-meta", text: `${row.amount} ${row.base_unit}` });

				mountDeleteButton(rowEl, {
					label: "Remove serving",
					confirmMessage: `Remove log unit "${row.label}"?`,
					onDelete: () => {
						this.rows = this.rows.filter(r => r.serving_id !== row.serving_id);
						if (this.selectedDefaultId === row.serving_id) {
							this.selectedDefaultId = base;
						}
						renderList();
					},
				});
			}
		};

		renderList();

		const addSection = contentEl.createEl("div", { cls: "add-serving-form" });
		addSection.createEl("h3", { text: "Add unit" });

		const addRow = addSection.createEl("div", { cls: "form-row add-serving-row" });
		const idGroup = addRow.createEl("div", { cls: "input-group" });
		idGroup.createEl("label", { text: "Id" });
		const idInput = idGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		idInput.placeholder = "can_330";

		const labelGroup = addRow.createEl("div", { cls: "input-group" });
		labelGroup.createEl("label", { text: "Label" });
		const labelInput = labelGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		labelInput.placeholder = "Can (330 ml)";

		const amountGroup = addRow.createEl("div", { cls: "input-group" });
		amountGroup.createEl("label", { text: `Amount (${base})` });
		const amountInput = amountGroup.createEl("input", { type: "number" }) as HTMLInputElement;
		amountInput.step = "any";

		const addUnit = () => {
			const servingId = parseServingIdInput(idInput.value);
			const amount = parseFloat(amountInput.value);
			const row = buildCustomServingRow(
				this.ingredient.ingredient,
				servingId,
				labelInput.value.trim(),
				amount,
				base,
				this.rows
			);
			if (typeof row === "string") {
				new Notice(row);
				return;
			}

			this.rows.push(row);
			if (this.rows.length === 1) {
				this.selectedDefaultId = row.serving_id;
				row.is_default = true;
			}

			idInput.value = "";
			labelInput.value = "";
			amountInput.value = "";
			renderList();
			new Notice(`Added "${row.label}" — click Save to persist`);
			idInput.focus();
		};

		const addBtn = addSection.createEl("button", {
			text: "Add unit",
			cls: "mod-button add-serving-btn",
			attr: { type: "button" },
		});
		addBtn.addEventListener("click", addUnit);

		for (const input of [idInput, labelInput, amountInput]) {
			input.addEventListener("keydown", (e: KeyboardEvent) => {
				if (e.key === "Enter") {
					e.preventDefault();
					addUnit();
				}
			});
		}

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		actions.createEl("button", { cls: "mod-cta", text: "Save", attr: { type: "button" } })
			.addEventListener("click", async () => {
				const defaultId = this.selectedDefaultId || base;
				for (const r of this.rows) {
					r.is_default = r.serving_id === defaultId;
				}
				try {
					await this.onSave(this.rows, defaultId);
					this.close();
				} catch (err) {
					console.error("Failed to save log units", err);
					new Notice("Failed to save log units — check console for details");
				}
			});
		actions.createEl("button", { text: "Cancel", attr: { type: "button" } })
			.addEventListener("click", () => this.close());
	}

	onClose() {
		this.contentEl.empty();
	}
}
