import { Modal, Notice } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { parseIngredientsCSV, formatIngredientsCSV, type Ingredient } from "../utils/ingredients-csv";

function formatNumber(value: number | null): string {
	if (value === null) return "—";
	return value.toFixed(1);
}

export class IngredientsDatabase {
	private container: HTMLElement;
	private plugin: DietTrackerPlugin;
	private widgetEl: HTMLElement | null = null;
	private ingredients: Ingredient[] = [];
	private tableBody: HTMLElement | null = null;
	private searchInput: HTMLInputElement | null = null;
	private filteredIngredients: Ingredient[] = [];

	constructor(container: HTMLElement, plugin: DietTrackerPlugin) {
		this.container = container;
		this.plugin = plugin;
	}

	private get ingredientsFilePath(): string {
		return this.plugin.settings.ingredientsFilePath;
	}

	async render() {
		this.widgetEl = this.container.createEl("div", { cls: "ingredients-database" });
		
		await this.loadData();
		this.filteredIngredients = [...this.ingredients];
		
		this.renderToolbar();
		this.renderTable();
	}

	private async loadData() {
		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.ingredientsFilePath);
			if (file && "read" in this.plugin.app.vault) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.ingredients = parseIngredientsCSV(content);
			}
		} catch (e) {
			this.ingredients = [];
		}
	}

	private renderToolbar() {
		if (!this.widgetEl) return;

		const toolbar = this.widgetEl.createEl("div", { cls: "ingredients-toolbar" });

		const searchGroup = toolbar.createEl("div", { cls: "search-group" });
		this.searchInput = searchGroup.createEl("input", {
			type: "text",
			cls: "search-input",
			placeholder: "Search ingredients..."
		}) as HTMLInputElement;
		
		this.searchInput.addEventListener("input", () => {
			this.filterIngredients();
		});

		const actions = toolbar.createEl("div", { cls: "toolbar-actions" });
		
		const addBtn = actions.createEl("button", { cls: "add-btn", text: "+ Add Ingredient" });
		addBtn.addEventListener("click", () => this.openAddModal());

		const refreshBtn = actions.createEl("button", { cls: "refresh-btn", text: "↻" });
		refreshBtn.addEventListener("click", () => this.refresh());
	}

	private filterIngredients() {
		const query = this.searchInput?.value.toLowerCase() || "";
		
		if (!query) {
			this.filteredIngredients = [...this.ingredients];
		} else {
			this.filteredIngredients = this.ingredients.filter(ing => 
				ing.ingredient.toLowerCase().includes(query) ||
				ing.notes.toLowerCase().includes(query)
			);
		}
		
		this.renderTableBody();
	}

	private renderTable() {
		if (!this.widgetEl) return;

		const tableWrapper = this.widgetEl.createEl("div", { cls: "ingredients-table-wrapper" });
		const table = tableWrapper.createEl("table", { cls: "ingredients-table" });

		const thead = table.createEl("thead");
		const headerRow = thead.createEl("tr");
		
		const columns = [
			{ key: "ingredient", label: "Ingredient", width: "180px" },
			{ key: "unit", label: "Unit", width: "100px" },
			{ key: "kcal", label: "kcal", width: "70px" },
			{ key: "protein_g", label: "Protein", width: "70px" },
			{ key: "fat_g", label: "Fat", width: "70px" },
			{ key: "carbs_g", label: "Carbs", width: "70px" },
			{ key: "fiber_g", label: "Fiber", width: "70px" },
			{ key: "notes", label: "Notes", width: "auto" },
			{ key: "actions", label: "", width: "80px" }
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

		this.filteredIngredients.forEach((ingredient, index) => {
			const row = this.createIngredientRow(ingredient);
			this.tableBody?.appendChild(row);
		});
	}

	private createIngredientRow(ingredient: Ingredient): HTMLTableRowElement {
		const row = document.createElement("tr");
		row.className = "ingredient-row";

		const createEditableCell = (
			value: string | number | null, 
			field: keyof Ingredient,
			type: "text" | "number" = "text"
		) => {
			const isNumeric = type === "number";
			const td = row.createEl("td", { cls: `editable-cell${isNumeric ? " numeric-cell" : ""}` });
			const display = td.createEl("span", { cls: "cell-display" });
			display.textContent = isNumeric ? formatNumber(value as number | null) : (value === null ? "—" : String(value));
			
			const input = td.createEl("input", { 
				cls: "cell-input hidden",
				type: type
			}) as HTMLInputElement;
			if (isNumeric) {
				input.step = "0.1";
			}
			input.value = value === null ? "" : String(value);

			display.addEventListener("dblclick", () => {
				display.addClass("hidden");
				input.removeClass("hidden");
				input.focus();
				input.select();
			});

			input.addEventListener("blur", async () => {
				await this.updateField(ingredient, field, input.value, type);
				display.textContent = isNumeric 
					? formatNumber(input.value ? parseFloat(input.value) : null)
					: (input.value || "—");
				input.addClass("hidden");
				display.removeClass("hidden");
			});

			input.addEventListener("keydown", (e) => {
				if (e.key === "Enter") {
					input.blur();
				} else if (e.key === "Escape") {
					input.value = value === null ? "" : String(value);
					input.addClass("hidden");
					display.removeClass("hidden");
				}
			});

			return td;
		};

		createEditableCell(ingredient.ingredient, "ingredient", "text");
		createEditableCell(ingredient.unit, "unit", "text");
		createEditableCell(ingredient.kcal, "kcal", "number");
		createEditableCell(ingredient.protein_g, "protein_g", "number");
		createEditableCell(ingredient.fat_g, "fat_g", "number");
		createEditableCell(ingredient.carbs_g, "carbs_g", "number");
		createEditableCell(ingredient.fiber_g, "fiber_g", "number");

		const notesCell = row.createEl("td", { cls: "notes-cell" });
		const notesContent = notesCell.createEl("div", { cls: "notes-content" });
		
		if (ingredient.notes) {
			const truncated = ingredient.notes.length > 50 
				? ingredient.notes.substring(0, 50) + "..." 
				: ingredient.notes;
			notesContent.textContent = truncated;
			
			if (ingredient.notes.length > 50) {
				notesContent.addClass("has-more");
				notesContent.setAttribute("title", "Click to view full notes");
			}
			
			notesContent.addEventListener("click", () => {
				this.openNotesModal(ingredient);
			});
		} else {
			notesContent.textContent = "—";
			notesContent.addClass("empty-notes");
			notesContent.addEventListener("click", () => {
				this.openNotesModal(ingredient);
			});
		}

		const actionsCell = row.createEl("td", { cls: "actions-cell" });
		
		const deleteBtn = actionsCell.createEl("button", { cls: "delete-row-btn", text: "×" });
		deleteBtn.setAttribute("title", "Delete ingredient");
		deleteBtn.addEventListener("click", async () => {
			if (confirm(`Delete "${ingredient.ingredient}"?`)) {
				await this.deleteIngredient(ingredient);
				new Notice(`Deleted ${ingredient.ingredient}`);
			}
		});

		return row;
	}

	private async updateField(
		ingredient: Ingredient, 
		field: keyof Ingredient, 
		value: string,
		type: "text" | "number"
	) {
		const index = this.ingredients.findIndex(i => i.ingredient === ingredient.ingredient);
		if (index === -1) return;

		if (type === "number") {
			(this.ingredients[index] as any)[field] = value ? parseFloat(value) : null;
		} else {
			(this.ingredients[index] as any)[field] = value;
		}

		await this.saveIngredients();
	}

	private openNotesModal(ingredient: Ingredient) {
		const modal = new NotesModal(this.plugin.app, ingredient, async (newNotes) => {
			const index = this.ingredients.findIndex(i => i.ingredient === ingredient.ingredient);
			if (index !== -1) {
				this.ingredients[index].notes = newNotes;
				await this.saveIngredients();
				this.filterIngredients();
				new Notice("Notes updated");
			}
		});
		modal.open();
	}

	private openAddModal() {
		const modal = new AddIngredientModal(this.plugin.app, async (newIngredient) => {
			if (this.ingredients.some(i => i.ingredient === newIngredient.ingredient)) {
				new Notice(`Ingredient "${newIngredient.ingredient}" already exists`);
				return;
			}
			
			this.ingredients.push(newIngredient);
			this.ingredients.sort((a, b) => a.ingredient.localeCompare(b.ingredient));
			await this.saveIngredients();
			this.filterIngredients();
			new Notice(`Added ${newIngredient.ingredient}`);
		});
		modal.open();
	}

	private async deleteIngredient(ingredient: Ingredient) {
		this.ingredients = this.ingredients.filter(i => i.ingredient !== ingredient.ingredient);
		await this.saveIngredients();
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

class NotesModal extends Modal {
	private ingredient: Ingredient;
	private onSave: (notes: string) => Promise<void>;
	private isEditMode: boolean = false;

	constructor(app: any, ingredient: Ingredient, onSave: (notes: string) => Promise<void>) {
		super(app);
		this.ingredient = ingredient;
		this.onSave = onSave;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("notes-modal");
		this.renderViewMode();
	}

	private renderViewMode() {
		const { contentEl } = this;
		contentEl.empty();
		this.isEditMode = false;

		contentEl.createEl("h2", { text: this.ingredient.ingredient });
		contentEl.createEl("div", { cls: "notes-unit", text: `Unit: ${this.ingredient.unit}` });

		const notesSection = contentEl.createEl("div", { cls: "notes-section" });
		notesSection.createEl("h3", { text: "Notes" });
		
		const notesText = notesSection.createEl("div", { cls: "notes-text" });
		notesText.textContent = this.ingredient.notes || "No notes yet.";

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		
		const editBtn = actions.createEl("button", { cls: "mod-cta", text: "Edit Notes" });
		editBtn.addEventListener("click", () => this.renderEditMode());

		const closeBtn = actions.createEl("button", { text: "Close" });
		closeBtn.addEventListener("click", () => this.close());
	}

	private renderEditMode() {
		const { contentEl } = this;
		contentEl.empty();
		this.isEditMode = true;

		contentEl.createEl("h2", { text: `Edit Notes: ${this.ingredient.ingredient}` });

		const textarea = contentEl.createEl("textarea", { cls: "notes-textarea" }) as HTMLTextAreaElement;
		textarea.value = this.ingredient.notes;
		textarea.rows = 10;
		textarea.placeholder = "Enter notes about this ingredient...";

		const actions = contentEl.createEl("div", { cls: "modal-actions" });

		const saveBtn = actions.createEl("button", { cls: "mod-cta", text: "Save" });
		saveBtn.addEventListener("click", async () => {
			await this.onSave(textarea.value);
			this.ingredient.notes = textarea.value;
			this.renderViewMode();
		});

		const cancelBtn = actions.createEl("button", { text: "Cancel" });
		cancelBtn.addEventListener("click", () => this.renderViewMode());
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class AddIngredientModal extends Modal {
	private onSave: (ingredient: Ingredient) => Promise<void>;

	constructor(app: any, onSave: (ingredient: Ingredient) => Promise<void>) {
		super(app);
		this.onSave = onSave;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("add-ingredient-modal");

		contentEl.createEl("h2", { text: "Add New Ingredient" });

		const form = contentEl.createEl("div", { cls: "add-ingredient-form" });

		const createField = (label: string, type: string, required: boolean = false): HTMLInputElement => {
			const group = form.createEl("div", { cls: "input-group" });
			group.createEl("label", { text: label + (required ? " *" : "") });
			const input = group.createEl("input", { type }) as HTMLInputElement;
			if (type === "number") input.step = "0.1";
			return input;
		};

		const row1 = form.createEl("div", { cls: "form-row" });
		
		const nameGroup = row1.createEl("div", { cls: "input-group" });
		nameGroup.createEl("label", { text: "Ingredient Name *" });
		const nameInput = nameGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		nameInput.placeholder = "e.g., chicken_breast";

		const unitGroup = row1.createEl("div", { cls: "input-group" });
		unitGroup.createEl("label", { text: "Unit *" });
		const unitInput = unitGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		unitInput.placeholder = "e.g., 100g";

		const row2 = form.createEl("div", { cls: "form-row macros-row" });

		const kcalGroup = row2.createEl("div", { cls: "input-group" });
		kcalGroup.createEl("label", { text: "kcal" });
		const kcalInput = kcalGroup.createEl("input", { type: "number" }) as HTMLInputElement;
		kcalInput.step = "0.1";

		const proteinGroup = row2.createEl("div", { cls: "input-group" });
		proteinGroup.createEl("label", { text: "Protein (g)" });
		const proteinInput = proteinGroup.createEl("input", { type: "number" }) as HTMLInputElement;
		proteinInput.step = "0.1";

		const fatGroup = row2.createEl("div", { cls: "input-group" });
		fatGroup.createEl("label", { text: "Fat (g)" });
		const fatInput = fatGroup.createEl("input", { type: "number" }) as HTMLInputElement;
		fatInput.step = "0.1";

		const row3 = form.createEl("div", { cls: "form-row macros-row" });

		const carbsGroup = row3.createEl("div", { cls: "input-group" });
		carbsGroup.createEl("label", { text: "Carbs (g)" });
		const carbsInput = carbsGroup.createEl("input", { type: "number" }) as HTMLInputElement;
		carbsInput.step = "0.1";

		const fiberGroup = row3.createEl("div", { cls: "input-group" });
		fiberGroup.createEl("label", { text: "Fiber (g)" });
		const fiberInput = fiberGroup.createEl("input", { type: "number" }) as HTMLInputElement;
		fiberInput.step = "0.1";

		const notesGroup = form.createEl("div", { cls: "input-group full-width" });
		notesGroup.createEl("label", { text: "Notes" });
		const notesInput = notesGroup.createEl("textarea") as HTMLTextAreaElement;
		notesInput.rows = 3;
		notesInput.placeholder = "Optional notes about this ingredient...";

		const actions = contentEl.createEl("div", { cls: "modal-actions" });

		const saveBtn = actions.createEl("button", { cls: "mod-cta", text: "Add Ingredient" });
		saveBtn.addEventListener("click", async () => {
			if (!nameInput.value.trim()) {
				new Notice("Ingredient name is required");
				return;
			}
			if (!unitInput.value.trim()) {
				new Notice("Unit is required");
				return;
			}

			const newIngredient: Ingredient = {
				ingredient: nameInput.value.trim().toLowerCase().replace(/\s+/g, "_"),
				unit: unitInput.value.trim(),
				kcal: kcalInput.value ? parseFloat(kcalInput.value) : null,
				protein_g: proteinInput.value ? parseFloat(proteinInput.value) : null,
				fat_g: fatInput.value ? parseFloat(fatInput.value) : null,
				carbs_g: carbsInput.value ? parseFloat(carbsInput.value) : null,
				fiber_g: fiberInput.value ? parseFloat(fiberInput.value) : null,
				notes: notesInput.value
			};

			await this.onSave(newIngredient);
			this.close();
		});

		const cancelBtn = actions.createEl("button", { text: "Cancel" });
		cancelBtn.addEventListener("click", () => this.close());
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}
