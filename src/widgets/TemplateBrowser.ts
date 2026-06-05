import { Modal, Notice, setIcon } from "obsidian";
import type DietTrackerPlugin from "../../main";
import {
	type MealTemplate, type MealTemplatesData, type MealPart,
	parseMealTemplates, formatMealTemplates, createMealTemplate, createMealPart, generateId
} from "@diet-tracker/core";
import { parseIngredientsCSV, type Ingredient } from "@diet-tracker/core";
import { parseIngredientServingsCSV, type IngredientServingRow } from "@diet-tracker/core";
import { migrateLegacyServings } from "@diet-tracker/core";
import { getDefaultUnitForIngredient, mountPartUnitControls } from "@diet-tracker/core";
import {
	calculatePartMacros, formatMacroValue,
	emptyMacros, addMacros, type Macros
} from "@diet-tracker/core";
import { mountServingsInput, readServingsInput, setupInlineIngredientPicker } from "./meal-planner-modals";

export interface TemplateBrowserOptions {
	/** When set, show "Add to plan" on each template */
	onPick?: (template: MealTemplate, servings: number) => void | Promise<void>;
	/** When false, omit the in-widget h1 (use shell page title in ItemView). Default true. */
	showPageTitle?: boolean;
}

export class TemplateBrowser {
	private container: HTMLElement;
	private plugin: DietTrackerPlugin;
	private options: TemplateBrowserOptions;
	private rootEl: HTMLElement | null = null;

	private templates: MealTemplatesData = { templates: [] };
	private ingredients: Ingredient[] = [];
	private ingredientServings: IngredientServingRow[] = [];
	private searchQuery = "";
	private selectedId: string | null = null;
	private isCreating = false;
	private draftParts: MealPart[] = [];
	private draftName = "";
	private fileWatcherRef: unknown = null;

	constructor(container: HTMLElement, plugin: DietTrackerPlugin, options: TemplateBrowserOptions = {}) {
		this.container = container;
		this.plugin = plugin;
		this.options = options;
	}

	private get mealTemplatesPath(): string {
		return this.plugin.settings.mealTemplatesPath;
	}

	private get ingredientsFilePath(): string {
		return this.plugin.settings.ingredientsFilePath;
	}

	async render() {
		this.rootEl = this.container.createEl("div", { cls: "template-browser" });
		await this.loadData();
		this.registerFileWatcher();
		this.renderContent();
	}

	private registerFileWatcher() {
		this.fileWatcherRef = this.plugin.app.vault.on("modify", (file) => {
			if (file.path === this.mealTemplatesPath || file.path === this.ingredientsFilePath) {
				this.refresh(false);
			}
		});
		this.plugin.registerEvent(this.fileWatcherRef as any);
	}

	private get ingredientServingsFilePath(): string {
		return this.plugin.settings.ingredientServingsFilePath;
	}

	private async loadData() {
		await this.loadIngredients();
		await this.loadIngredientServings();
		await this.loadTemplates();
	}

	private async loadTemplates() {
		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.mealTemplatesPath);
			if (file) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.templates = parseMealTemplates(content);
			} else {
				this.templates = { templates: [] };
			}
		} catch {
			this.templates = { templates: [] };
		}
	}

	private async loadIngredientServings() {
		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.ingredientServingsFilePath);
			let rows: IngredientServingRow[] = [];
			if (file) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				rows = parseIngredientServingsCSV(content);
			}
			this.ingredientServings = migrateLegacyServings(this.ingredients, rows).rows;
		} catch {
			this.ingredientServings = migrateLegacyServings(this.ingredients, []).rows;
		}
	}

	private async loadIngredients() {
		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.ingredientsFilePath);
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
		let currentPath = "";
		for (const part of parts) {
			currentPath = currentPath ? `${currentPath}/${part}` : part;
			if (!this.plugin.app.vault.getAbstractFileByPath(currentPath)) {
				await this.plugin.app.vault.createFolder(currentPath);
			}
		}
	}

	private getFilteredTemplates(): MealTemplate[] {
		const q = this.searchQuery.toLowerCase().trim();
		const sorted = [...this.templates.templates].sort((a, b) => a.name.localeCompare(b.name));
		if (!q) return sorted;
		return sorted.filter(t =>
			t.name.toLowerCase().includes(q) ||
			t.parts.some(p => p.ingredient.toLowerCase().includes(q))
		);
	}

	private getSelectedTemplate(): MealTemplate | null {
		if (!this.selectedId) return null;
		return this.templates.templates.find(t => t.id === this.selectedId) ?? null;
	}

	private renderContent() {
		if (!this.rootEl) return;
		this.rootEl.empty();

		this.renderHeader();

		const body = this.rootEl.createEl("div", { cls: "template-browser-body" });
		this.renderListPanel(body.createEl("div", { cls: "template-browser-list-panel" }));
		this.renderDetailPanel(body.createEl("div", { cls: "template-browser-detail-panel" }));
	}

	private renderHeader() {
		if (!this.rootEl) return;

		const showPageTitle = this.options.showPageTitle !== false;
		const header = this.rootEl.createEl("div", {
			cls: `template-browser-header${showPageTitle ? "" : " template-browser-header--embedded"}`,
		});

		if (showPageTitle) {
			const titleBlock = header.createEl("div", { cls: "template-browser-title-block" });
			titleBlock.createEl("h1", { text: "Template Browser" });
			titleBlock.createEl("p", {
				cls: "template-browser-subtitle",
				text: `${this.templates.templates.length} saved · ${this.mealTemplatesPath}`,
			});
		} else {
			header.createEl("p", {
				cls: "template-browser-subtitle",
				text: `${this.templates.templates.length} saved · ${this.mealTemplatesPath}`,
			});
		}

		const toolbar = header.createEl("div", { cls: "template-browser-toolbar" });
		const searchInput = toolbar.createEl("input", {
			type: "search",
			cls: "template-browser-search",
			attr: { placeholder: "Search templates or ingredients…" }
		}) as HTMLInputElement;
		searchInput.value = this.searchQuery;
		searchInput.addEventListener("input", () => {
			this.searchQuery = searchInput.value;
			this.renderContent();
		});

		const newBtn = toolbar.createEl("button", { cls: "action-btn primary", text: "+ New template" });
		newBtn.addEventListener("click", () => this.startCreate());

		const refreshBtn = toolbar.createEl("button", { cls: "action-btn", text: "↻" });
		refreshBtn.addEventListener("click", () => this.refresh(true));
	}

	private renderListPanel(panel: HTMLElement) {
		const filtered = this.getFilteredTemplates();

		if (filtered.length === 0) {
			panel.createEl("div", {
				cls: "empty-message",
				text: this.searchQuery
					? "No templates match your search."
					: "No templates yet. Click + New template to create one."
			});
			return;
		}

		const list = panel.createEl("div", { cls: "template-browser-list" });
		for (const template of filtered) {
			const item = list.createEl("button", {
				cls: `template-browser-list-item${this.selectedId === template.id && !this.isCreating ? " selected" : ""}`
			});
			item.createEl("span", { cls: "list-item-name", text: template.name });
			item.createEl("span", {
				cls: "list-item-meta",
				text: `${template.parts.length} ingredients · ${this.formatTemplateMacrosShort(template)}`
			});
			item.addEventListener("click", () => {
				this.selectedId = template.id;
				this.isCreating = false;
				this.renderContent();
			});
		}
	}

	private renderDetailPanel(panel: HTMLElement) {
		if (this.isCreating) {
			const existing = this.selectedId ? this.getSelectedTemplate() : null;
			this.renderEditorPanel(panel, existing);
			return;
		}

		const template = this.getSelectedTemplate();
		if (!template) {
			panel.addClass("template-browser-detail-empty");
			panel.createEl("p", { text: "Select a template to view details, or create a new one." });
			return;
		}

		panel.removeClass("template-browser-detail-empty");

		const header = panel.createEl("div", { cls: "template-detail-header" });
		const titleBlock = header.createEl("div", { cls: "template-detail-title" });

		const titleRow = titleBlock.createEl("div", { cls: "template-detail-title-row" });
		titleRow.createEl("h2", { text: template.name });

		const titleActions = titleRow.createEl("div", { cls: "template-title-actions" });
		if (this.options.onPick) {
			const pickRow = titleActions.createEl("div", { cls: "template-pick-row" });
			const servingsInput = mountServingsInput(pickRow, { label: "Count", inputCls: "servings-input servings-input--compact" });
			pickRow.createEl("button", { cls: "action-btn primary template-add-btn", text: "Add to plan" })
				.addEventListener("click", async () => {
					const servings = readServingsInput(servingsInput);
					if (servings === null) {
						new Notice("Enter a valid count (positive number)");
						return;
					}
					await this.options.onPick?.(template, servings);
				});
		}

		const editBtn = titleActions.createEl("button", {
			cls: "template-edit-btn",
			attr: { "aria-label": "Edit template" }
		});
		setIcon(editBtn.createSpan({ cls: "template-btn-icon" }), "pencil");
		editBtn.createSpan({ cls: "template-edit-label", text: "Edit" });
		editBtn.addEventListener("click", () => this.startEdit(template));

		const iconGroup = titleActions.createEl("div", { cls: "template-icon-btn-group" });
		const dupBtn = iconGroup.createEl("button", {
			cls: "template-icon-btn",
			attr: { "aria-label": "Duplicate template", title: "Duplicate" }
		});
		setIcon(dupBtn.createSpan(), "copy");
		dupBtn.addEventListener("click", () => this.duplicateTemplate(template));

		const deleteBtn = iconGroup.createEl("button", {
			cls: "template-icon-btn danger",
			attr: { "aria-label": "Delete template", title: "Delete" }
		});
		setIcon(deleteBtn.createSpan(), "trash-2");
		deleteBtn.addEventListener("click", () => this.deleteTemplate(template));

		this.renderMacrosHero(titleBlock, template.parts);

		this.renderTemplatePartsTable(panel, template.parts);
	}

	private renderEditorPanel(panel: HTMLElement, existing: MealTemplate | null) {
		panel.empty();
		const titleBlock = panel.createEl("div", { cls: "template-detail-title" });
		titleBlock.createEl("h2", { text: existing ? `Edit: ${existing.name}` : "New template" });
		if (this.draftParts.length > 0) {
			this.renderMacrosHero(titleBlock, this.draftParts);
		}

		const form = panel.createEl("div", { cls: "template-editor-form" });
		const nameGroup = form.createEl("div", { cls: "input-group" });
		nameGroup.createEl("label", { text: "Template name" });
		const nameInput = nameGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		nameInput.value = this.draftName;

		const partsSection = form.createEl("div", { cls: "parts-section" });
		partsSection.createEl("label", { text: "Ingredients" });
		const partsList = partsSection.createEl("div", { cls: "template-editor-parts" });
		this.renderDraftPartsList(partsList);

		const addRow = partsSection.createEl("div", { cls: "template-editor-add-row" });
		const pickerWrap = addRow.createEl("div", { cls: "inline-ingredient-picker" });
		setupInlineIngredientPicker(pickerWrap, {
			ingredients: this.ingredients,
			onSelect: (ing) => {
				this.draftParts.push(createMealPart(
					ing.ingredient,
					1,
					getDefaultUnitForIngredient(ing, this.ingredientServings)
				));
				this.renderContent();
			},
		});

		const actions = panel.createEl("div", { cls: "template-editor-actions" });
		actions.createEl("button", { cls: "mod-cta", text: existing ? "Save changes" : "Create template" })
			.addEventListener("click", async () => {
				const name = nameInput.value.trim();
				if (!name) {
					new Notice("Template name is required");
					return;
				}
				if (this.draftParts.length === 0) {
					new Notice("Add at least one ingredient");
					return;
				}
				if (existing) {
					const idx = this.templates.templates.findIndex(t => t.id === existing.id);
					if (idx >= 0) {
						this.templates.templates[idx] = {
							...existing,
							name,
							parts: this.draftParts.map(p => ({ ...p }))
						};
						this.selectedId = existing.id;
					}
				} else {
					const created = createMealTemplate(name, this.draftParts.map(p => ({ ...p })));
					this.templates.templates.push(created);
					this.selectedId = created.id;
				}
				this.isCreating = false;
				await this.saveTemplates();
				this.renderContent();
				new Notice(existing ? "Template updated" : "Template created");
			});

		if (existing || this.isCreating) {
			actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => {
				this.isCreating = false;
				if (existing) this.selectedId = existing.id;
				this.renderContent();
			});
		}
	}

	private renderDraftPartsList(container: HTMLElement) {
		container.empty();
		if (this.draftParts.length === 0) {
			container.createEl("p", { cls: "entry-empty-hint", text: "Search and click an ingredient below to add it." });
			return;
		}

		for (let i = 0; i < this.draftParts.length; i++) {
			const part = this.draftParts[i];
			const row = container.createEl("div", { cls: "template-editor-part-row" });

			const qtyUnitWrap = row.createEl("span", { cls: "part-qty-unit-wrap" });
			const ingredient = this.ingredients.find(ing => ing.ingredient === part.ingredient);
			mountPartUnitControls(qtyUnitWrap, {
				part,
				ingredient,
				servingRows: this.ingredientServings,
				onChange: () => { this.renderContent(); },
			});

			const label = ingredient?.ingredient || part.ingredient;
			row.createEl("span", { cls: "part-ingredient-name", text: label.replace(/_/g, " ") });

			row.createEl("button", { cls: "entry-action-btn danger", text: "×" }).addEventListener("click", () => {
				this.draftParts.splice(i, 1);
				this.renderContent();
			});
		}
	}

	private renderTemplatePartsTable(container: HTMLElement, parts: MealPart[]) {
		const table = container.createEl("table", { cls: "macros-table template-parts-table" });
		const thead = table.createEl("thead");
		const headerRow = thead.createEl("tr");
		["Ingredient", "kcal", "P", "F", "C"].forEach(h => headerRow.createEl("th", { text: h }));

		const tbody = table.createEl("tbody");
		for (const part of parts) {
			const row = tbody.createEl("tr");
			const name = this.ingredients.find(i => i.ingredient === part.ingredient)?.ingredient || part.ingredient;
			row.createEl("td", { text: `${part.quantity} ${part.unit} ${name.replace(/_/g, " ")}` });
			const macros = calculatePartMacros(part, this.ingredients, this.ingredientServings);
			if (macros) {
				row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.kcal, 0) });
				row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.protein) });
				row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.fat) });
				row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.carbs) });
			} else {
				for (let i = 0; i < 4; i++) row.createEl("td", { cls: "col-macro unknown", text: "?" });
			}
		}
	}

	private computeTotalMacros(parts: MealPart[]): Macros {
		let total = emptyMacros();
		for (const part of parts) {
			const m = calculatePartMacros(part, this.ingredients, this.ingredientServings);
			if (m) total = addMacros(total, m);
		}
		return total;
	}

	private renderMacrosHero(container: HTMLElement, parts: MealPart[]) {
		const total = this.computeTotalMacros(parts);
		const hero = container.createEl("div", { cls: "template-macros-hero" });

		const kcalStat = hero.createEl("div", { cls: "macro-stat macro-stat-kcal" });
		kcalStat.createEl("span", { cls: "macro-stat-value", text: formatMacroValue(total.kcal, 0) });
		kcalStat.createEl("span", { cls: "macro-stat-label", text: "kcal" });

		const row = hero.createEl("div", { cls: "macro-stat-row" });
		for (const [label, value] of [
			["Protein", `${formatMacroValue(total.protein)}g`],
			["Fat", `${formatMacroValue(total.fat)}g`],
			["Carbs", `${formatMacroValue(total.carbs)}g`],
			["Fiber", `${formatMacroValue(total.fiber)}g`]
		]) {
			const stat = row.createEl("div", { cls: "macro-stat" });
			stat.createEl("span", { cls: "macro-stat-value", text: value });
			stat.createEl("span", { cls: "macro-stat-label", text: label });
		}
	}

	private formatTemplateMacrosShort(template: MealTemplate): string {
		const m = this.computeTotalMacros(template.parts);
		return `${formatMacroValue(m.kcal, 0)} kcal`;
	}

	private startCreate() {
		this.isCreating = true;
		this.selectedId = null;
		this.draftName = "";
		this.draftParts = [];
		this.renderContent();
	}

	private startEdit(template: MealTemplate) {
		this.isCreating = true;
		this.selectedId = template.id;
		this.draftName = template.name;
		this.draftParts = template.parts.map(p => ({ ...p }));
		this.renderContent();
	}

	private async duplicateTemplate(template: MealTemplate) {
		const copy = createMealTemplate(
			`${template.name} (copy)`,
			template.parts.map(p => ({ ...p }))
		);
		this.templates.templates.push(copy);
		this.selectedId = copy.id;
		this.isCreating = false;
		await this.saveTemplates();
		this.renderContent();
		new Notice(`Duplicated: ${template.name}`);
	}

	private async deleteTemplate(template: MealTemplate) {
		if (!confirm(`Delete template "${template.name}"?`)) return;
		this.templates.templates = this.templates.templates.filter(t => t.id !== template.id);
		if (this.selectedId === template.id) this.selectedId = null;
		await this.saveTemplates();
		this.renderContent();
		new Notice(`Deleted: ${template.name}`);
	}

	async refresh(notify = true) {
		await this.loadData();
		this.renderContent();
		if (notify) new Notice("Templates refreshed");
	}

	destroy() {
		if (this.rootEl) this.rootEl.remove();
	}
}

/** Full-screen modal browser — useful from meal planner without leaving the tab */
export class TemplateBrowserModal extends Modal {
	private browser: TemplateBrowser | null = null;

	constructor(
		app: any,
		private plugin: DietTrackerPlugin,
		private options: TemplateBrowserOptions = {}
	) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("template-browser-modal");
		contentEl.style.width = "90vw";
		contentEl.style.maxWidth = "960px";
		contentEl.style.maxHeight = "85vh";

		this.browser = new TemplateBrowser(contentEl, this.plugin, {
			...this.options,
			onPick: this.options.onPick
				? async (template, servings) => {
					await this.options.onPick!(template, servings);
					this.close();
				}
				: undefined
		});
		this.browser.render();
	}

	onClose() {
		this.browser?.destroy();
		this.contentEl.empty();
	}
}
