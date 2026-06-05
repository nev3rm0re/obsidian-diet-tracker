import { Modal, Notice } from "obsidian";
import type { DayPlan, MealPart, MealSlot, MealTemplate, SlotEntry } from "@diet-tracker/core";
import type { Ingredient } from "@diet-tracker/core";
import type { IngredientServingRow } from "@diet-tracker/core";
import type { InventoryLot } from "@diet-tracker/core";
import { previewEntryInventoryChanges, previewSlotInventoryChanges, hasInventoryForParts, formatInventoryChange, type InventoryChange } from "@diet-tracker/core";
import { applyLogAllRemainingInSlot, applyLogEntry, applyQuickLog, moveEntry } from "@diet-tracker/core";
import { createMealPart, scaleMealParts, getDefaultUnitForIngredient, formatLocalTimeHHmm } from "@diet-tracker/core";
import {
	formatPartDisplayLine,
	getIngredientDisplayName,
	ingredientIdFromDisplayName,
	resolveIngredientDisplayName,
	resolveSlotEntryDisplayName,
} from "@diet-tracker/core";
import { formatPartUnitDisplay } from "@diet-tracker/core";
import { mountPartUnitControls } from "@diet-tracker/core";
import { mountDeleteButton } from "../ui/diet-actions";
import { parseServingsValue } from "@diet-tracker/core";

export function mountServingsInput(
	container: HTMLElement,
	options: { label?: string; value?: number; inputCls?: string }
): HTMLInputElement {
	const wrap = container.createEl("div", { cls: "servings-input-wrap" });
	wrap.createEl("span", { cls: "servings-input-label", text: options.label ?? "Count" });
	const input = wrap.createEl("input", {
		type: "number",
		cls: options.inputCls ?? "servings-input",
		attr: { min: "0.01", step: "1", "aria-label": options.label ?? "Count" }
	}) as HTMLInputElement;
	input.value = String(options.value ?? 1);
	return input;
}

export function readServingsInput(input: HTMLInputElement): number | null {
	return parseServingsValue(input.value);
}

export interface InlineIngredientPickerOptions {
	ingredients: Ingredient[];
	onSelect: (ing: Ingredient) => void;
	/** Opens the ingredient form modal when search has no match (e.g. Plan "+ item"). */
	onCreate?: (query: string) => void;
}

function ingredientMatchesQuery(ing: Ingredient, normalized: string): boolean {
	const id = ing.ingredient.toLowerCase();
	const display = getIngredientDisplayName(ing).toLowerCase();
	return id.includes(normalized) || display.includes(normalized);
}

function hasExactIngredientMatch(ingredients: Ingredient[], query: string): boolean {
	const trimmed = query.trim();
	if (!trimmed) return true;
	const normalized = trimmed.toLowerCase();
	const derivedId = ingredientIdFromDisplayName(trimmed);
	return ingredients.some(i => {
		const id = i.ingredient.toLowerCase();
		const display = getIngredientDisplayName(i).toLowerCase();
		return (
			id === normalized ||
			display === normalized ||
			(derivedId !== "" && i.ingredient === derivedId)
		);
	});
}

export function setupInlineIngredientPicker(
	container: HTMLElement,
	options: InlineIngredientPickerOptions
) {
	const { ingredients, onSelect, onCreate } = options;

	const searchGroup = container.createEl("div", { cls: "input-group" });
	searchGroup.createEl("label", { text: "Search ingredient" });
	const searchInput = searchGroup.createEl("input", { type: "text" }) as HTMLInputElement;
	searchInput.placeholder = "Type to search, click to add…";

	const resultsContainer = container.createEl("div", { cls: "search-results hidden" });

	const clearAfterPick = () => {
		searchInput.value = "";
		resultsContainer.empty();
		resultsContainer.addClass("hidden");
		searchInput.focus();
	};

	const renderResults = (query: string) => {
		resultsContainer.empty();
		const normalized = query.toLowerCase().trim();
		const filtered = normalized
			? ingredients.filter(i => ingredientMatchesQuery(i, normalized))
			: ingredients;
		const toShow = filtered.slice(0, 10);
		const showCreate =
			Boolean(normalized && onCreate && !hasExactIngredientMatch(ingredients, query));

		if (toShow.length === 0 && !showCreate) {
			resultsContainer.addClass("hidden");
			return;
		}

		resultsContainer.removeClass("hidden");

		for (const ing of toShow) {
			const item = resultsContainer.createEl("div", { cls: "ingredient-result" });
			item.createEl("span", { cls: "ing-name", text: getIngredientDisplayName(ing) });
			item.createEl("span", { cls: "ing-unit", text: ing.unit });
			item.addEventListener("click", () => {
				onSelect(ing);
				clearAfterPick();
			});
		}

		if (showCreate) {
			const label = query.trim();
			const createItem = resultsContainer.createEl("div", {
				cls: "ingredient-result ingredient-result-create",
			});
			createItem.createEl("span", { cls: "ing-name", text: `Create "${label}"…` });
			createItem.createEl("span", { cls: "ing-unit", text: "new ingredient" });
			createItem.addEventListener("click", () => {
				onCreate!(label);
				clearAfterPick();
			});
		}

		if (filtered.length > 10) {
			resultsContainer.createEl("div", {
				cls: "more-results",
				text: `…and ${filtered.length - 10} more`,
			});
		}
	};

	searchInput.addEventListener("input", () => renderResults(searchInput.value));
	searchInput.addEventListener("focus", () => renderResults(searchInput.value));
}

export interface InlineMealPickerOptions {
	templates: MealTemplate[];
	onSelectTemplate: (template: MealTemplate, servings: number) => void | Promise<void>;
	onCreateMeal: (name: string) => void | Promise<void>;
	onOpenBrowser?: () => void;
}

function templateMatchesQuery(template: MealTemplate, normalized: string): boolean {
	return template.name.toLowerCase().includes(normalized);
}

function hasExactTemplateMatch(templates: MealTemplate[], query: string): boolean {
	const normalized = query.trim().toLowerCase();
	if (!normalized) return true;
	return templates.some(t => t.name.toLowerCase() === normalized);
}

function templatePartsSummary(template: MealTemplate): string {
	if (template.parts.length === 0) return "empty template";
	return template.parts
		.map(p => p.ingredient.replace(/_/g, " "))
		.slice(0, 3)
		.join(", ") + (template.parts.length > 3 ? "…" : "");
}

export function setupInlineMealPicker(container: HTMLElement, options: InlineMealPickerOptions) {
	const { templates, onSelectTemplate, onCreateMeal, onOpenBrowser } = options;

	const searchGroup = container.createEl("div", { cls: "input-group" });
	searchGroup.createEl("label", { text: "Search meal or template" });
	const searchInput = searchGroup.createEl("input", { type: "text" }) as HTMLInputElement;
	searchInput.placeholder = "Type to search templates or create a meal…";

	const countRow = container.createEl("div", { cls: "meal-picker-count-row" });
	const servingsInput = mountServingsInput(countRow, {
		label: "Count",
		inputCls: "servings-input servings-input--compact"
	});

	const resultsContainer = container.createEl("div", { cls: "search-results hidden" });

	const clearAfterPick = () => {
		searchInput.value = "";
		resultsContainer.empty();
		resultsContainer.addClass("hidden");
		searchInput.focus();
	};

	const renderResults = (query: string) => {
		resultsContainer.empty();
		const normalized = query.toLowerCase().trim();
		const filtered = normalized
			? templates.filter(t => templateMatchesQuery(t, normalized))
			: templates;
		const toShow = filtered.slice(0, 10);
		const showCreate = Boolean(normalized && !hasExactTemplateMatch(templates, query));

		if (toShow.length === 0 && !showCreate) {
			resultsContainer.addClass("hidden");
			return;
		}

		resultsContainer.removeClass("hidden");

		for (const template of toShow) {
			const item = resultsContainer.createEl("div", { cls: "meal-result" });
			item.createEl("span", { cls: "meal-result-name", text: template.name });
			item.createEl("span", {
				cls: "meal-result-meta",
				text: templatePartsSummary(template)
			});
			item.addEventListener("click", async () => {
				const servings = readServingsInput(servingsInput);
				if (servings === null) {
					new Notice("Enter a valid count (positive number)");
					return;
				}
				await onSelectTemplate(template, servings);
				clearAfterPick();
			});
		}

		if (showCreate) {
			const label = query.trim();
			const createItem = resultsContainer.createEl("div", {
				cls: "meal-result meal-result-create"
			});
			createItem.createEl("span", { cls: "meal-result-name", text: `Create "${label}"…` });
			createItem.createEl("span", { cls: "meal-result-meta", text: "new meal" });
			createItem.addEventListener("click", async () => {
				await onCreateMeal(label);
				clearAfterPick();
			});
		}

		if (filtered.length > 10) {
			resultsContainer.createEl("div", {
				cls: "more-results",
				text: `…and ${filtered.length - 10} more`
			});
		}
	};

	searchInput.addEventListener("input", () => renderResults(searchInput.value));
	searchInput.addEventListener("focus", () => renderResults(searchInput.value));

	if (onOpenBrowser) {
		const footer = container.createEl("div", { cls: "meal-picker-footer" });
		footer.createEl("button", {
			cls: "meal-picker-browser-link",
			text: "Browse all templates →"
		}).addEventListener("click", () => onOpenBrowser());
	}
}

export class AddMealTimeModal extends Modal {
	private defaultMealTimes: { name: string; suggestedTime: string }[];
	private onSave: (name: string, time: string) => Promise<void>;

	constructor(app: any, defaultMealTimes: { name: string; suggestedTime: string }[], onSave: (name: string, time: string) => Promise<void>) {
		super(app);
		this.defaultMealTimes = defaultMealTimes;
		this.onSave = onSave;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("add-meal-time-modal");
		contentEl.createEl("h2", { text: "Add meal time" });

		const form = contentEl.createEl("div", { cls: "meal-time-form" });
		const presetGroup = form.createEl("div", { cls: "input-group" });
		presetGroup.createEl("label", { text: "Quick select" });
		const presetSelect = presetGroup.createEl("select") as HTMLSelectElement;
		presetSelect.createEl("option", { value: "", text: "-- Custom --" });
		for (const preset of this.defaultMealTimes) {
			presetSelect.createEl("option", { value: preset.name, text: `${preset.name} (${preset.suggestedTime})` });
		}

		const nameGroup = form.createEl("div", { cls: "input-group" });
		nameGroup.createEl("label", { text: "Meal time name *" });
		const nameInput = nameGroup.createEl("input", { type: "text" }) as HTMLInputElement;

		const timeGroup = form.createEl("div", { cls: "input-group" });
		timeGroup.createEl("label", { text: "Planned time" });
		const timeInput = timeGroup.createEl("input", { type: "time" }) as HTMLInputElement;

		presetSelect.addEventListener("change", () => {
			const selected = this.defaultMealTimes.find(s => s.name === presetSelect.value);
			if (selected) {
				nameInput.value = selected.name;
				timeInput.value = selected.suggestedTime;
			}
		});

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		const saveBtn = actions.createEl("button", { cls: "mod-cta", text: "Add meal time" });
		saveBtn.addEventListener("click", async () => {
			if (!nameInput.value.trim()) {
				new Notice("Meal time name is required");
				return;
			}
			await this.onSave(nameInput.value.trim(), timeInput.value.trim());
			this.close();
		});
		actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
	}

	onClose() {
		this.contentEl.empty();
	}
}

export class SaveAsTemplateModal extends Modal {
	constructor(
		app: any,
		private entry: SlotEntry,
		private existingTemplateId: string | undefined,
		private onSave: (name: string, updateExisting: boolean) => Promise<void>
	) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("save-template-modal");
		contentEl.createEl("h2", { text: "Save as Template" });

		const partsSummary = this.entry.parts
			.map(p => `${p.quantity}${p.unit ? " " + p.unit : ""} ${p.ingredient.replace(/_/g, " ")}`)
			.join(", ");
		contentEl.createEl("p", { cls: "modal-hint", text: partsSummary || "No ingredients yet" });

		const form = contentEl.createEl("div", { cls: "input-group" });
		form.createEl("label", { text: "Template name" });
		const nameInput = form.createEl("input", { type: "text" }) as HTMLInputElement;
		nameInput.value = this.entry.name;

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		if (this.existingTemplateId) {
			actions.createEl("button", { cls: "mod-cta", text: "Update template" }).addEventListener("click", async () => {
				if (!nameInput.value.trim()) return;
				await this.onSave(nameInput.value.trim(), true);
				this.close();
			});
		}
		actions.createEl("button", { cls: this.existingTemplateId ? "" : "mod-cta", text: "Save new template" }).addEventListener("click", async () => {
			if (!nameInput.value.trim()) return;
			await this.onSave(nameInput.value.trim(), false);
			this.close();
		});
		actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
	}

	onClose() {
		this.contentEl.empty();
	}
}

export class MoveEntryModal extends Modal {
	constructor(
		app: any,
		private entryName: string,
		private plannedSlots: MealSlot[],
		private onMove: (toSlotId: string | "new", newName?: string) => Promise<void>
	) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("move-entry-modal");
		contentEl.createEl("h2", { text: `Move: ${this.entryName}` });

		const form = contentEl.createEl("div", { cls: "move-entry-form" });
		const targetGroup = form.createEl("div", { cls: "input-group" });
		targetGroup.createEl("label", { text: "Target meal time" });
		const select = targetGroup.createEl("select") as HTMLSelectElement;
		for (const slot of this.plannedSlots) {
			select.createEl("option", { value: slot.id, text: `${slot.name}${slot.plannedTime ? " (~" + slot.plannedTime + ")" : ""}` });
		}
		select.createEl("option", { value: "__new__", text: "+ New meal time" });

		const newNameGroup = form.createEl("div", { cls: "input-group hidden" });
		newNameGroup.createEl("label", { text: "New meal time name" });
		const newNameInput = newNameGroup.createEl("input", { type: "text" }) as HTMLInputElement;

		select.addEventListener("change", () => {
			if (select.value === "__new__") newNameGroup.removeClass("hidden");
			else newNameGroup.addClass("hidden");
		});

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		actions.createEl("button", { cls: "mod-cta", text: "Move" }).addEventListener("click", async () => {
			if (select.value === "__new__") {
				await this.onMove("new", newNameInput.value.trim() || "New meal time");
			} else {
				await this.onMove(select.value);
			}
			this.close();
		});
		actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
	}

	onClose() {
		this.contentEl.empty();
	}
}

export class LogEntryModal extends Modal {
	private inventoryPreviewEl: HTMLElement | null = null;
	private updateInventoryCheckbox: HTMLInputElement | null = null;
	private logQty: number;
	private partIndex?: number;
	private logWholeMeal: boolean;
	private servingsCooked = 1;

	constructor(
		app: any,
		private slot: MealSlot,
		private entry: SlotEntry,
		private ingredients: Ingredient[],
		private ingredientServings: IngredientServingRow[],
		private inventoryLots: InventoryLot[],
		private dayPlan: DayPlan,
		partIndex?: number,
		private onSave?: (plan: DayPlan, lots: InventoryLot[], warnings: string[], updateInventory: boolean) => Promise<void>,
		private dayRolloverMinutes: number | null = null
	) {
		super(app);
		this.partIndex = partIndex;
		this.logWholeMeal = entry.type === "meal" && partIndex === undefined;
		if (this.logWholeMeal) {
			this.logQty = entry.parts.some(p => p.quantity > 0) ? 1 : 0;
		} else {
			const part = partIndex !== undefined ? entry.parts[partIndex] : entry.parts[0];
			this.logQty = part?.quantity ?? 0;
		}
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("log-entry-modal");

		const part = this.partIndex !== undefined ? this.entry.parts[this.partIndex] : this.entry.parts[0];
		const maxQty = part?.quantity ?? 0;

		contentEl.createEl("h2", { text: `Log: ${resolveSlotEntryDisplayName(this.entry, this.ingredients)}` });

		const form = contentEl.createEl("div", { cls: "log-form" });
		const timeGroup = form.createEl("div", { cls: "input-group" });
		timeGroup.createEl("label", { text: "Time eaten" });
		const timeInput = timeGroup.createEl("input", { type: "time" }) as HTMLInputElement;
		const useCurrentLabel = form.createEl("label", { cls: "log-inventory-toggle" });
		const useCurrentCheckbox = useCurrentLabel.createEl("input", { type: "checkbox" }) as HTMLInputElement;
		useCurrentLabel.createSpan({ text: " Use current time" });
		const defaultTime = this.slot.plannedTime?.replace(/[^0-9:]/g, "").slice(0, 5)
			|| this.slot.loggedAt?.replace(/[^0-9:]/g, "").slice(0, 5);
		const setTimeValue = () => {
			if (useCurrentCheckbox.checked) {
				const now = new Date();
				timeInput.value = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
			} else if (defaultTime) {
				timeInput.value = defaultTime;
			} else {
				const now = new Date();
				timeInput.value = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
			}
		};
		setTimeValue();
		useCurrentCheckbox.addEventListener("change", setTimeValue);

		if (this.logWholeMeal) {
			const remainingParts = this.entry.parts.filter(p => p.quantity > 0);
			form.createEl("p", { cls: "log-entry-hint", text: "All remaining ingredients in this meal will be logged." });
			const list = form.createEl("ul", { cls: "log-entry-parts-list" });
			for (const remaining of remainingParts) {
				list.createEl("li", {
					text: formatPartDisplayLine(remaining, this.ingredients, this.ingredientServings)
				});
			}

			const cookedGroup = form.createEl("div", { cls: "input-group" });
			cookedGroup.createEl("label", { text: "Servings cooked" });
			const cookedInput = cookedGroup.createEl("input", { type: "number" }) as HTMLInputElement;
			cookedInput.step = "0.5";
			cookedInput.min = "1";
			cookedInput.value = String(this.servingsCooked);
			form.createEl("p", {
				cls: "log-entry-hint",
				text: "If you cooked a bigger batch, all its ingredients leave inventory now (you log one serving's calories; the rest is leftover).",
			});
			cookedInput.addEventListener("input", () => {
				this.servingsCooked = Math.max(1, parseFloat(cookedInput.value) || 1);
				this.renderInventoryPreview();
			});
		} else {
			const qtyGroup = form.createEl("div", { cls: "input-group" });
			qtyGroup.createEl("label", { text: "Quantity to log" });
			const qtyInput = qtyGroup.createEl("input", { type: "number" }) as HTMLInputElement;
			qtyInput.value = String(this.logQty);
			qtyInput.step = "0.1";
			qtyInput.max = String(maxQty);
			form.createEl("p", {
				cls: "log-entry-hint",
				text: part
					? `${formatPartUnitDisplay(part, this.ingredients.find(i => i.ingredient === part.ingredient), this.ingredientServings)} remaining`
					: "",
			});

			qtyInput.addEventListener("input", () => {
				this.logQty = Math.min(parseFloat(qtyInput.value) || 0, maxQty);
				this.renderInventoryPreview();
			});
		}

		const consumedPreview = this.getPreviewConsumedParts();
		const showInventory = hasInventoryForParts(
			consumedPreview,
			this.ingredients,
			this.inventoryLots,
			this.ingredientServings
		);

		if (showInventory) {
			contentEl.createEl("h3", { text: "Inventory" });
			const inventoryOptions = contentEl.createEl("div", { cls: "log-inventory-options" });
			const updateLabel = inventoryOptions.createEl("label", { cls: "log-inventory-toggle" });
			this.updateInventoryCheckbox = updateLabel.createEl("input", { type: "checkbox" }) as HTMLInputElement;
			this.updateInventoryCheckbox.checked = true;
			updateLabel.createSpan({ text: " Update inventory when logging" });
			this.updateInventoryCheckbox.addEventListener("change", () => this.renderInventoryPreview());

			this.inventoryPreviewEl = contentEl.createEl("div", { cls: "log-inventory-preview" });
			this.renderInventoryPreview();
		}

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		actions.createEl("button", { cls: "mod-cta", text: "Log" }).addEventListener("click", async () => {
			const canLog = this.logWholeMeal
				? this.entry.parts.some(p => p.quantity > 0)
				: this.logQty > 0;
			if (!canLog) {
				new Notice("Nothing left to log for this item");
				return;
			}
			const updateInventory = this.updateInventoryCheckbox?.checked ?? true;

			const result = applyLogEntry({
				plan: this.dayPlan,
				planSlotId: this.slot.id,
				entryId: this.entry.id,
				partIndex: this.partIndex,
				loggedAt: timeInput.value,
				logQuantity: this.logWholeMeal ? undefined : this.logQty,
				updateInventory,
				ingredients: this.ingredients,
				inventoryLots: this.inventoryLots,
				servingRows: this.ingredientServings,
				dayRolloverMinutes: this.dayRolloverMinutes,
				inventoryDeductParts:
					this.logWholeMeal && this.servingsCooked !== 1 ? this.getInventoryDeductParts() : undefined,
			});

			if (!result.logged) {
				result.warnings.forEach(w => new Notice(w, 6000));
				return;
			}

			await this.onSave?.(result.plan, result.inventoryLots, result.warnings, updateInventory);
			this.close();
		});
		actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
	}

	private getPreviewConsumedParts(): MealPart[] {
		if (this.logWholeMeal) {
			return this.entry.parts
				.filter(p => p.quantity > 0)
				.map(p => ({ ingredient: p.ingredient, quantity: p.quantity, unit: p.unit }));
		}
		const part = this.partIndex !== undefined ? this.entry.parts[this.partIndex] : this.entry.parts[0];
		if (!part) return [];
		return [{ ingredient: part.ingredient, quantity: this.logQty, unit: part.unit }];
	}

	/** Parts to deduct from inventory — the full cooked batch for whole-meal logs. */
	private getInventoryDeductParts(): MealPart[] {
		const base = this.getPreviewConsumedParts();
		if (this.logWholeMeal && this.servingsCooked !== 1) {
			return base.map(p => ({ ...p, quantity: p.quantity * this.servingsCooked }));
		}
		return base;
	}

	private renderInventoryPreview() {
		if (!this.inventoryPreviewEl) return;
		this.inventoryPreviewEl.empty();

		if (!(this.updateInventoryCheckbox?.checked ?? true)) {
			this.inventoryPreviewEl.createEl("p", { cls: "log-inventory-muted", text: "Inventory will not be updated." });
			return;
		}

		const part = this.partIndex !== undefined ? this.entry.parts[this.partIndex] : this.entry.parts[0];
		if (!part && !this.logWholeMeal) return;

		const consumed = this.getInventoryDeductParts();
		if (consumed.length === 0) return;

		const changes = previewEntryInventoryChanges(
			this.entry,
			this.ingredients,
			this.inventoryLots,
			consumed,
			this.ingredientServings
		);
		this.renderChangesTable(changes);
	}

	private renderChangesTable(changes: InventoryChange[]) {
		if (!this.inventoryPreviewEl) return;
		const applied = changes.filter(c => c.applied);
		const skipped = changes.filter(c => !c.applied);

		if (applied.length === 0 && skipped.length === 0) {
			this.inventoryPreviewEl!.createEl("p", { cls: "log-inventory-muted", text: "No inventory changes." });
			return;
		}

		if (applied.length > 0) {
			const table = this.inventoryPreviewEl!.createEl("table", { cls: "log-inventory-table" });
			const headerRow = table.createEl("thead").createEl("tr");
			["Lot", "Used", "Before", "After"].forEach(h => headerRow.createEl("th", { text: h }));
			const tbody = table.createEl("tbody");
			for (const change of applied) {
				const row = tbody.createEl("tr");
				row.createEl("td", { text: change.lotLabel });
				row.createEl("td", { text: change.partSummary });
				row.createEl("td", { cls: "numeric-cell", text: change.beforeDisplay ?? `${change.before} ${change.unit}` });
				row.createEl("td", { cls: "numeric-cell", text: change.afterDisplay ?? `${change.after} ${change.unit}` });
			}
		}

		for (const change of skipped) {
			this.inventoryPreviewEl!.createEl("p", {
				cls: "log-inventory-skipped",
				text: `${change.partSummary}: ${change.skipReason || "not tracked"}`
			});
		}
	}

	onClose() {
		this.contentEl.empty();
	}
}

export class LogAllRemainingModal extends Modal {
	constructor(
		app: any,
		private slot: MealSlot,
		private ingredients: Ingredient[],
		private ingredientServings: IngredientServingRow[],
		private inventoryLots: InventoryLot[],
		private dayPlan: DayPlan,
		private onSave: (plan: DayPlan, lots: InventoryLot[], warnings: string[], updateInventory: boolean) => Promise<void>,
		private dayRolloverMinutes: number | null = null
	) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("log-entry-modal");
		contentEl.createEl("h2", { text: `Log all: ${this.slot.name}` });

		const form = contentEl.createEl("div", { cls: "log-form" });
		const timeGroup = form.createEl("div", { cls: "input-group" });
		timeGroup.createEl("label", { text: "Time eaten" });
		const timeInput = timeGroup.createEl("input", { type: "time" }) as HTMLInputElement;
		const useCurrentLabel = form.createEl("label", { cls: "log-inventory-toggle" });
		const useCurrentCheckbox = useCurrentLabel.createEl("input", { type: "checkbox" }) as HTMLInputElement;
		useCurrentLabel.createSpan({ text: " Use current time" });
		const defaultTime = this.slot.plannedTime?.replace(/[^0-9:]/g, "").slice(0, 5);
		const setTimeValue = () => {
			if (useCurrentCheckbox.checked) {
				const now = new Date();
				timeInput.value = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
			} else if (defaultTime) {
				timeInput.value = defaultTime;
			} else {
				const now = new Date();
				timeInput.value = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
			}
		};
		setTimeValue();
		useCurrentCheckbox.addEventListener("change", setTimeValue);

		const slotParts = this.slot.entries.flatMap(e => e.parts.filter(p => p.quantity > 0));
		const showInventory = hasInventoryForParts(slotParts, this.ingredients, this.inventoryLots, this.ingredientServings);

		let updateCheckbox: HTMLInputElement | null = null;
		if (showInventory) {
			const inventoryOptions = contentEl.createEl("div", { cls: "log-inventory-options" });
			const updateLabel = inventoryOptions.createEl("label", { cls: "log-inventory-toggle" });
			updateCheckbox = updateLabel.createEl("input", { type: "checkbox" }) as HTMLInputElement;
			updateCheckbox.checked = true;
			updateLabel.createSpan({ text: " Update inventory when logging" });

			const previewEl = contentEl.createEl("div", { cls: "log-inventory-preview" });
			const changes = previewSlotInventoryChanges(this.slot, this.ingredients, this.inventoryLots, this.ingredientServings);
			for (const change of changes.filter(c => c.applied)) {
				previewEl.createEl("p", { text: formatInventoryChange(change) });
			}
		}

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		actions.createEl("button", { cls: "mod-cta", text: "Log all remaining" }).addEventListener("click", async () => {
			const result = applyLogAllRemainingInSlot(
				this.dayPlan,
				this.slot.id,
				timeInput.value,
				updateCheckbox?.checked ?? false,
				this.ingredients,
				this.inventoryLots,
				this.dayRolloverMinutes,
				this.ingredientServings
			);
			if (!result.logged) {
				result.warnings.forEach(w => new Notice(w, 6000));
				return;
			}
			await this.onSave(result.plan, result.inventoryLots, result.warnings, updateCheckbox?.checked ?? false);
			this.close();
		});
		actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
	}

	onClose() {
		this.contentEl.empty();
	}
}

export class EditLogMealTimeModal extends Modal {
	constructor(
		app: any,
		private slot: MealSlot,
		private ingredients: Ingredient[],
		private ingredientServings: IngredientServingRow[],
		private onSave: (slot: MealSlot) => Promise<void>,
		private onDelete?: () => Promise<void>
	) {
		super(app);
		this.slot = JSON.parse(JSON.stringify(slot));
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("edit-meal-time-modal");
		contentEl.createEl("h2", { text: `Edit: ${this.slot.name}` });

		const form = contentEl.createEl("div", { cls: "edit-meal-time-form" });
		const metaRow = form.createEl("div", { cls: "form-row edit-meal-time-meta" });

		const nameGroup = metaRow.createEl("div", { cls: "input-group input-group-compact" });
		nameGroup.createEl("label", { text: "Name" });
		const nameInput = nameGroup.createEl("input", {
			type: "text",
			cls: "edit-meal-time-input-compact",
		}) as HTMLInputElement;
		nameInput.value = this.slot.name;

		const timeGroup = metaRow.createEl("div", { cls: "input-group input-group-compact" });
		timeGroup.createEl("label", { text: "Time" });
		const timeInput = timeGroup.createEl("input", {
			type: "time",
			cls: "edit-meal-time-input-compact",
		}) as HTMLInputElement;
		if (this.slot.loggedAt) timeInput.value = this.slot.loggedAt.replace(/[^0-9:]/g, "");

		const entriesEl = form.createEl("div", { cls: "edit-entries" });
		this.renderEntriesEditor(entriesEl);

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		actions.createEl("button", { cls: "mod-cta", text: "Save" }).addEventListener("click", async () => {
			this.slot.name = nameInput.value.trim() || this.slot.name;
			this.slot.loggedAt = timeInput.value;
			await this.onSave(this.slot);
			this.close();
		});
		actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());

		if (this.onDelete) {
			const deleteBtn = actions.createEl("button", { cls: "mod-warning", text: "Delete meal time" });
			deleteBtn.addEventListener("click", async () => {
				if (!confirm(`Delete logged meal time "${this.slot.name}"?`)) return;
				await this.onDelete!();
				this.close();
			});
		}
	}

	private renderEntriesEditor(container: HTMLElement) {
		container.empty();

		if (this.slot.entries.length === 0) {
			container.createEl("p", { cls: "edit-entry-empty", text: "No entries in this meal time." });
			return;
		}

		for (const entry of this.slot.entries) {
			const entryEl = container.createEl("div", { cls: "edit-entry" });
			const entryHeader = entryEl.createEl("div", { cls: "edit-entry-header" });
			entryHeader.createEl("strong", { text: resolveSlotEntryDisplayName(entry, this.ingredients) });
			mountDeleteButton(entryHeader, {
				label: "Remove entry from log",
				confirmMessage: `Remove "${resolveSlotEntryDisplayName(entry, this.ingredients)}" from this log?`,
				onDelete: () => {
					this.slot.entries = this.slot.entries.filter(e => e.id !== entry.id);
					this.renderEntriesEditor(container);
				},
			});

			for (const part of entry.parts) {
				const row = entryEl.createEl("div", { cls: "edit-part" });
				const ingredient = this.ingredients.find(i => i.ingredient === part.ingredient);
				const displayName = resolveIngredientDisplayName(part.ingredient, this.ingredients);

				const qtyUnitWrap = row.createEl("span", { cls: "part-qty-unit-wrap" });
				mountPartUnitControls(qtyUnitWrap, {
					part,
					ingredient,
					servingRows: this.ingredientServings,
					onChange: () => {},
				});
				row.createEl("span", { cls: "edit-part-name", text: displayName });
			}
		}
	}

	onClose() {
		this.contentEl.empty();
	}
}

export class LeftoverModal extends Modal {
	constructor(
		app: any,
		private defaultName: string,
		private alreadySaved: boolean,
		private onSave: (name: string, servings: number) => Promise<void>
	) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("leftover-modal");
		contentEl.createEl("h2", { text: "Mark as leftover" });
		contentEl.createEl("p", {
			cls: "leftover-hint",
			text: this.alreadySaved
				? "Adds an inventory leftover with a 2-day reminder so you can finish it later."
				: "Saves this meal and adds an inventory leftover with a 2-day reminder so you can finish it later.",
		});

		const nameGroup = contentEl.createEl("div", { cls: "input-group" });
		nameGroup.createEl("label", { text: "Meal name" });
		const nameInput = nameGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		nameInput.value = this.defaultName;

		const servingsGroup = contentEl.createEl("div", { cls: "input-group" });
		servingsGroup.createEl("label", { text: "Servings left" });
		const servingsInput = servingsGroup.createEl("input", { type: "number" }) as HTMLInputElement;
		servingsInput.step = "0.5";
		servingsInput.min = "0.1";
		servingsInput.value = "1";

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		actions.createEl("button", { cls: "mod-cta", text: "Save leftover" }).addEventListener("click", async () => {
			const name = nameInput.value.trim() || this.defaultName.trim() || "Leftover meal";
			const servings = parseServingsValue(servingsInput.value);
			if (servings === null) {
				new Notice("Enter a valid number of servings");
				return;
			}
			await this.onSave(name, servings);
			this.close();
		});
		actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
	}

	onClose() {
		this.contentEl.empty();
	}
}

type QuickLogMode = "ingredient" | "meal";

export class QuickLogModal extends Modal {
	private mode: QuickLogMode = "ingredient";
	private selectedIngredient: Ingredient | null = null;
	private ingredientPart: MealPart | null = null;
	private selectedTemplate: MealTemplate | null = null;
	private templateServings = 1;
	private bodyEl: HTMLElement | null = null;
	private timeInput: HTMLInputElement | null = null;
	private updateInventory = true;

	constructor(
		app: any,
		private ingredients: Ingredient[],
		private templates: MealTemplate[],
		private ingredientServings: IngredientServingRow[],
		private inventoryLots: InventoryLot[],
		private dayPlan: DayPlan,
		private onSave: (plan: DayPlan, lots: InventoryLot[], warnings: string[], updateInventory: boolean) => Promise<void>,
		private dayRolloverMinutes: number | null = null
	) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("quick-log-modal");
		contentEl.createEl("h2", { text: "Quick log" });
		contentEl.createEl("p", {
			cls: "quick-log-hint",
			text: "Log a meal or ingredient straight to today — no meal time needed.",
		});

		const toggle = contentEl.createEl("div", { cls: "quick-log-toggle" });
		const ingBtn = toggle.createEl("button", { text: "Ingredient" });
		const mealBtn = toggle.createEl("button", { text: "Meal" });
		const syncToggle = () => {
			ingBtn.toggleClass("is-active", this.mode === "ingredient");
			mealBtn.toggleClass("is-active", this.mode === "meal");
		};
		ingBtn.addEventListener("click", () => {
			this.mode = "ingredient";
			syncToggle();
			this.renderBody();
		});
		mealBtn.addEventListener("click", () => {
			this.mode = "meal";
			syncToggle();
			this.renderBody();
		});
		syncToggle();

		this.bodyEl = contentEl.createEl("div", { cls: "quick-log-body" });
		this.renderBody();

		const timeGroup = contentEl.createEl("div", { cls: "input-group" });
		timeGroup.createEl("label", { text: "Time" });
		this.timeInput = timeGroup.createEl("input", { type: "time" }) as HTMLInputElement;
		this.timeInput.value = formatLocalTimeHHmm();

		const invLabel = contentEl.createEl("label", { cls: "log-inventory-toggle" });
		const invCheckbox = invLabel.createEl("input", { type: "checkbox" }) as HTMLInputElement;
		invCheckbox.checked = this.updateInventory;
		invLabel.createSpan({ text: " Update inventory when logging" });
		invCheckbox.addEventListener("change", () => {
			this.updateInventory = invCheckbox.checked;
		});

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		actions.createEl("button", { cls: "mod-cta", text: "Log" }).addEventListener("click", () => void this.submit());
		actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
	}

	private renderBody() {
		if (!this.bodyEl) return;
		this.bodyEl.empty();
		if (this.mode === "ingredient") {
			this.renderIngredientBody(this.bodyEl);
		} else {
			this.renderMealBody(this.bodyEl);
		}
	}

	private renderIngredientBody(host: HTMLElement) {
		const picker = host.createEl("div", { cls: "quick-log-picker" });
		setupInlineIngredientPicker(picker, {
			ingredients: this.ingredients,
			onSelect: (ing) => {
				this.selectedIngredient = ing;
				this.ingredientPart = createMealPart(
					ing.ingredient,
					1,
					getDefaultUnitForIngredient(ing, this.ingredientServings)
				);
				this.renderBody();
			},
		});

		if (this.selectedIngredient && this.ingredientPart) {
			const selected = host.createEl("div", { cls: "quick-log-selected" });
			const qtyWrap = selected.createEl("span", { cls: "part-qty-unit-wrap" });
			mountPartUnitControls(qtyWrap, {
				part: this.ingredientPart,
				ingredient: this.selectedIngredient,
				servingRows: this.ingredientServings,
				onChange: () => {},
			});
			selected.createEl("span", {
				cls: "part-ingredient-name",
				text: getIngredientDisplayName(this.selectedIngredient),
			});
		}
	}

	private renderMealBody(host: HTMLElement) {
		const picker = host.createEl("div", { cls: "quick-log-picker" });
		setupInlineMealPicker(picker, {
			templates: this.templates,
			onSelectTemplate: (template, servings) => {
				this.selectedTemplate = template;
				this.templateServings = servings;
				this.renderBody();
			},
			onCreateMeal: () => {
				new Notice("Create meals in the Plan section; Quick log only picks existing templates.");
			},
		});

		if (this.selectedTemplate) {
			const selected = host.createEl("div", { cls: "quick-log-selected" });
			selected.createEl("span", {
				cls: "part-ingredient-name",
				text: `${this.selectedTemplate.name} ×${this.templateServings}`,
			});
		}
	}

	private async submit() {
		const loggedAt = this.timeInput?.value || formatLocalTimeHHmm();

		let consumed: MealPart[];
		let entry: { type: "ingredient" | "meal"; name: string; templateId?: string };

		if (this.mode === "ingredient") {
			if (!this.selectedIngredient || !this.ingredientPart || this.ingredientPart.quantity <= 0) {
				new Notice("Pick an ingredient and quantity first");
				return;
			}
			consumed = [{ ...this.ingredientPart }];
			entry = { type: "ingredient", name: getIngredientDisplayName(this.selectedIngredient) };
		} else {
			if (!this.selectedTemplate) {
				new Notice("Pick a meal template first");
				return;
			}
			consumed = scaleMealParts(
				this.selectedTemplate.parts.map(p => ({ ...p })),
				this.templateServings
			);
			entry = { type: "meal", name: this.selectedTemplate.name, templateId: this.selectedTemplate.id };
		}

		const result = applyQuickLog({
			plan: this.dayPlan,
			loggedAt,
			entry,
			consumed,
			updateInventory: this.updateInventory,
			ingredients: this.ingredients,
			inventoryLots: this.inventoryLots,
			servingRows: this.ingredientServings,
			rolloverMinutes: this.dayRolloverMinutes,
		});

		await this.onSave(result.plan, result.inventoryLots, result.warnings, this.updateInventory);
		result.warnings.forEach(w => new Notice(w, 5000));
		this.close();
	}

	onClose() {
		this.contentEl.empty();
	}
}
