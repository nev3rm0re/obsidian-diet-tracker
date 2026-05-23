import { Modal, Notice } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { 
	type MealTemplate, type MealTemplatesData, type MealPart,
	parseMealTemplates, formatMealTemplates, createMealTemplate, createMealPart, generateId
} from "../utils/meals-json";
import { parseIngredientsCSV, type Ingredient } from "../utils/ingredients-csv";
import { calculatePartMacros, formatMacroValue, type Macros, emptyMacros, addMacros } from "../utils/macro-calculator";

export class MealTemplates {
	private container: HTMLElement;
	private plugin: DietTrackerPlugin;
	private widgetEl: HTMLElement | null = null;
	
	private templates: MealTemplatesData = { templates: [] };
	private ingredients: Ingredient[] = [];

	constructor(container: HTMLElement, plugin: DietTrackerPlugin) {
		this.container = container;
		this.plugin = plugin;
	}

	private get mealTemplatesPath(): string {
		return this.plugin.settings.mealTemplatesPath;
	}

	private get ingredientsFilePath(): string {
		return this.plugin.settings.ingredientsFilePath;
	}

	async render() {
		this.widgetEl = this.container.createEl("div", { cls: "meal-templates" });
		
		await this.loadData();
		this.renderContent();
	}

	private async loadData() {
		await Promise.all([
			this.loadTemplates(),
			this.loadIngredients()
		]);
	}

	private async loadTemplates() {
		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.mealTemplatesPath);
			if (file) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.templates = parseMealTemplates(content);
			}
		} catch {
			this.templates = { templates: [] };
		}
	}

	private async loadIngredients() {
		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.ingredientsFilePath);
			if (file) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.ingredients = parseIngredientsCSV(content);
			}
		} catch {
			this.ingredients = [];
		}
	}

	private async saveTemplates() {
		const content = formatMealTemplates(this.templates);
		const file = this.plugin.app.vault.getAbstractFileByPath(this.mealTemplatesPath);
		if (file) {
			await this.plugin.app.vault.modify(file as any, content);
		} else {
			await this.ensureDirectoryExists(this.mealTemplatesPath);
			await this.plugin.app.vault.create(this.mealTemplatesPath, content);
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

	private renderContent() {
		if (!this.widgetEl) return;
		this.widgetEl.empty();

		this.renderHeader();
		this.renderTemplatesList();
	}

	private renderHeader() {
		if (!this.widgetEl) return;

		const header = this.widgetEl.createEl("div", { cls: "templates-header" });
		header.createEl("h1", { text: "Meal Templates" });

		const actions = header.createEl("div", { cls: "header-actions" });

		const addBtn = actions.createEl("button", { cls: "action-btn primary", text: "+ New Template" });
		addBtn.addEventListener("click", () => this.openAddTemplateModal());

		const refreshBtn = actions.createEl("button", { cls: "action-btn", text: "↻" });
		refreshBtn.addEventListener("click", () => this.refresh());
	}

	private renderTemplatesList() {
		if (!this.widgetEl) return;

		const listContainer = this.widgetEl.createEl("div", { cls: "templates-list" });

		if (this.templates.templates.length === 0) {
			listContainer.createEl("div", { 
				cls: "empty-message", 
				text: "No meal templates yet. Click '+ New Template' to create one." 
			});
			return;
		}

		for (const template of this.templates.templates) {
			this.renderTemplateCard(listContainer, template);
		}
	}

	private renderTemplateCard(container: HTMLElement, template: MealTemplate) {
		const card = container.createEl("div", { cls: "template-card" });

		const cardHeader = card.createEl("div", { cls: "template-card-header" });
		cardHeader.createEl("span", { cls: "template-card-name", text: template.name });

		const cardActions = cardHeader.createEl("div", { cls: "template-card-actions" });

		const editBtn = cardActions.createEl("button", { cls: "template-action-btn", text: "Edit" });
		editBtn.addEventListener("click", () => this.openEditTemplateModal(template));

		const deleteBtn = cardActions.createEl("button", { cls: "template-action-btn danger", text: "Delete" });
		deleteBtn.addEventListener("click", () => this.deleteTemplate(template));

		const partsContainer = card.createEl("div", { cls: "template-parts" });

		let totalMacros = emptyMacros();

		for (const part of template.parts) {
			const partEl = partsContainer.createEl("div", { cls: "template-part" });
			partEl.createEl("span", { 
				cls: "part-desc", 
				text: `${part.quantity} ${part.unit} ${part.ingredient}` 
			});

			const macros = calculatePartMacros(part, this.ingredients);
			if (macros) {
				partEl.createEl("span", { 
					cls: "part-macros", 
					text: `${formatMacroValue(macros.kcal, 0)} | ${formatMacroValue(macros.protein)}P` 
				});
				totalMacros = addMacros(totalMacros, macros);
			}
		}

		const totalEl = card.createEl("div", { cls: "template-total" });
		totalEl.createEl("span", { text: "Total:" });
		totalEl.createEl("span", { 
			cls: "total-macros",
			text: `${formatMacroValue(totalMacros.kcal, 0)} kcal | ${formatMacroValue(totalMacros.protein)}g P | ${formatMacroValue(totalMacros.fat)}g F | ${formatMacroValue(totalMacros.carbs)}g C`
		});
	}

	private openAddTemplateModal() {
		const modal = new EditTemplateModal(
			this.plugin.app,
			null,
			this.ingredients,
			async (template) => {
				this.templates.templates.push(template);
				await this.saveTemplates();
				this.renderContent();
				new Notice(`Created template: ${template.name}`);
			}
		);
		modal.open();
	}

	private openEditTemplateModal(template: MealTemplate) {
		const modal = new EditTemplateModal(
			this.plugin.app,
			template,
			this.ingredients,
			async (updatedTemplate) => {
				const index = this.templates.templates.findIndex(t => t.id === template.id);
				if (index >= 0) {
					this.templates.templates[index] = updatedTemplate;
					await this.saveTemplates();
					this.renderContent();
					new Notice(`Updated template: ${updatedTemplate.name}`);
				}
			}
		);
		modal.open();
	}

	private async deleteTemplate(template: MealTemplate) {
		if (!confirm(`Delete template "${template.name}"?`)) return;

		this.templates.templates = this.templates.templates.filter(t => t.id !== template.id);
		await this.saveTemplates();
		this.renderContent();
		new Notice(`Deleted template: ${template.name}`);
	}

	async refresh() {
		await this.loadData();
		this.renderContent();
		new Notice("Templates refreshed");
	}

	destroy() {
		if (this.widgetEl) {
			this.widgetEl.remove();
		}
	}
}

class EditTemplateModal extends Modal {
	private template: MealTemplate | null;
	private ingredients: Ingredient[];
	private onSave: (template: MealTemplate) => Promise<void>;
	private editedParts: MealPart[];
	private partsContainer: HTMLElement | null = null;

	constructor(
		app: any, 
		template: MealTemplate | null, 
		ingredients: Ingredient[], 
		onSave: (template: MealTemplate) => Promise<void>
	) {
		super(app);
		this.template = template;
		this.ingredients = ingredients;
		this.onSave = onSave;
		this.editedParts = template ? template.parts.map(p => ({ ...p })) : [];
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("edit-template-modal");

		contentEl.createEl("h2", { text: this.template ? "Edit Template" : "New Template" });

		const form = contentEl.createEl("div", { cls: "template-form" });

		const nameGroup = form.createEl("div", { cls: "input-group" });
		nameGroup.createEl("label", { text: "Template name *" });
		const nameInput = nameGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		nameInput.value = this.template?.name || "";
		nameInput.placeholder = "e.g., Classic Breakfast";

		const partsSection = form.createEl("div", { cls: "parts-section" });
		partsSection.createEl("label", { text: "Ingredients" });
		
		this.partsContainer = partsSection.createEl("div", { cls: "parts-list" });
		this.renderParts();

		const addPartBtn = partsSection.createEl("button", { cls: "add-part-btn", text: "+ Add Ingredient" });
		addPartBtn.addEventListener("click", () => {
			this.openAddPartModal();
		});

		const actions = contentEl.createEl("div", { cls: "modal-actions" });

		const saveBtn = actions.createEl("button", { cls: "mod-cta", text: this.template ? "Save" : "Create" });
		saveBtn.addEventListener("click", async () => {
			if (!nameInput.value.trim()) {
				new Notice("Template name is required");
				return;
			}

			const template: MealTemplate = {
				id: this.template?.id || generateId(),
				name: nameInput.value.trim(),
				parts: this.editedParts
			};

			await this.onSave(template);
			this.close();
		});

		const cancelBtn = actions.createEl("button", { text: "Cancel" });
		cancelBtn.addEventListener("click", () => this.close());
	}

	private renderParts() {
		if (!this.partsContainer) return;
		this.partsContainer.empty();

		if (this.editedParts.length === 0) {
			this.partsContainer.createEl("div", { cls: "empty-parts", text: "No ingredients added yet" });
			return;
		}

		for (let i = 0; i < this.editedParts.length; i++) {
			const part = this.editedParts[i];
			const partEl = this.partsContainer.createEl("div", { cls: "part-item editable" });

			const qtyInput = partEl.createEl("input", { type: "number", cls: "part-qty" }) as HTMLInputElement;
			qtyInput.value = String(part.quantity);
			qtyInput.step = "0.1";
			qtyInput.addEventListener("change", () => {
				part.quantity = parseFloat(qtyInput.value) || 0;
			});

			partEl.createEl("span", { cls: "part-unit", text: part.unit });
			partEl.createEl("span", { cls: "part-ingredient", text: part.ingredient });

			const removeBtn = partEl.createEl("button", { cls: "remove-part-btn", text: "×" });
			removeBtn.addEventListener("click", () => {
				this.editedParts.splice(i, 1);
				this.renderParts();
			});
		}
	}

	private openAddPartModal() {
		const modal = new AddPartToTemplateModal(this.app, this.ingredients, (part) => {
			this.editedParts.push(part);
			this.renderParts();
		});
		modal.open();
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class AddPartToTemplateModal extends Modal {
	private ingredients: Ingredient[];
	private onAdd: (part: MealPart) => void;
	private filteredIngredients: Ingredient[] = [];

	constructor(app: any, ingredients: Ingredient[], onAdd: (part: MealPart) => void) {
		super(app);
		this.ingredients = ingredients;
		this.filteredIngredients = ingredients;
		this.onAdd = onAdd;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("add-part-modal");

		contentEl.createEl("h2", { text: "Add Ingredient" });

		const form = contentEl.createEl("div", { cls: "part-form" });

		const searchGroup = form.createEl("div", { cls: "input-group" });
		searchGroup.createEl("label", { text: "Search ingredient" });
		const searchInput = searchGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		searchInput.placeholder = "Type to search...";

		const resultsContainer = form.createEl("div", { cls: "search-results" });

		const selectedGroup = form.createEl("div", { cls: "input-group hidden selected-ingredient-group" });
		selectedGroup.createEl("label", { text: "Selected" });
		const selectedDisplay = selectedGroup.createEl("div", { cls: "selected-ingredient" });
		let selectedIngredient: Ingredient | null = null;

		const qtyGroup = form.createEl("div", { cls: "input-group hidden qty-group" });
		qtyGroup.createEl("label", { text: "Quantity" });
		const qtyRow = qtyGroup.createEl("div", { cls: "qty-row" });
		const qtyInput = qtyRow.createEl("input", { type: "number" }) as HTMLInputElement;
		qtyInput.step = "0.1";
		qtyInput.value = "1";
		const unitDisplay = qtyRow.createEl("span", { cls: "unit-display" });

		searchInput.addEventListener("input", () => {
			const query = searchInput.value.toLowerCase();
			this.filteredIngredients = query
				? this.ingredients.filter(i => i.ingredient.toLowerCase().includes(query))
				: this.ingredients;
			this.renderResults(resultsContainer, (ing) => {
				selectedIngredient = ing;
				selectedDisplay.textContent = `${ing.ingredient} (${ing.unit})`;
				unitDisplay.textContent = ing.unit;
				selectedGroup.removeClass("hidden");
				qtyGroup.removeClass("hidden");
				resultsContainer.addClass("hidden");
				searchInput.value = "";
			});
		});

		this.renderResults(resultsContainer, (ing) => {
			selectedIngredient = ing;
			selectedDisplay.textContent = `${ing.ingredient} (${ing.unit})`;
			unitDisplay.textContent = ing.unit;
			selectedGroup.removeClass("hidden");
			qtyGroup.removeClass("hidden");
			resultsContainer.addClass("hidden");
			searchInput.value = "";
		});

		const actions = contentEl.createEl("div", { cls: "modal-actions" });

		const addBtn = actions.createEl("button", { cls: "mod-cta", text: "Add" });
		addBtn.addEventListener("click", () => {
			if (!selectedIngredient) {
				new Notice("Please select an ingredient");
				return;
			}
			const qty = parseFloat(qtyInput.value) || 1;
			const part = createMealPart(selectedIngredient.ingredient, qty, selectedIngredient.unit);
			this.onAdd(part);
			this.close();
		});

		const cancelBtn = actions.createEl("button", { text: "Cancel" });
		cancelBtn.addEventListener("click", () => this.close());
	}

	private renderResults(container: HTMLElement, onSelect: (ing: Ingredient) => void) {
		container.empty();
		container.removeClass("hidden");

		const toShow = this.filteredIngredients.slice(0, 10);

		for (const ing of toShow) {
			const item = container.createEl("div", { cls: "ingredient-result" });
			item.createEl("span", { cls: "ing-name", text: ing.ingredient });
			item.createEl("span", { cls: "ing-unit", text: ing.unit });
			item.addEventListener("click", () => onSelect(ing));
		}

		if (this.filteredIngredients.length > 10) {
			container.createEl("div", { cls: "more-results", text: `...and ${this.filteredIngredients.length - 10} more` });
		}
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}
