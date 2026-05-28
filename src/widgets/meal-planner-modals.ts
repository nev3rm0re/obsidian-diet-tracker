import { Modal, Notice } from "obsidian";
import type { DayPlan, MealPart, MealSlot, MealTemplate, SlotEntry } from "../utils/meals-json";
import type { Ingredient } from "../utils/ingredients-csv";
import type { IngredientServingRow } from "../utils/ingredient-servings-csv";
import type { InventoryLot } from "../utils/inventory-lots-csv";
import { previewEntryInventoryChanges, type InventoryChange } from "../utils/inventory-resolver";
import { applyLogAllRemainingInSlot, applyLogEntry, moveEntry } from "../utils/log-entry";
import { getIngredientDisplayName } from "../utils/ingredient-display";
import { mountPartUnitControls } from "../utils/part-unit-control";
import { mountDeleteButton } from "../ui/diet-actions";

export function setupInlineIngredientPicker(
	container: HTMLElement,
	ingredients: Ingredient[],
	onSelect: (ing: Ingredient) => void
) {
	const searchGroup = container.createEl("div", { cls: "input-group" });
	searchGroup.createEl("label", { text: "Search ingredient" });
	const searchInput = searchGroup.createEl("input", { type: "text" }) as HTMLInputElement;
	searchInput.placeholder = "Type to search, click to add…";

	const resultsContainer = container.createEl("div", { cls: "search-results hidden" });

	const renderResults = (query: string) => {
		resultsContainer.empty();
		const normalized = query.toLowerCase().trim();
		const filtered = normalized
			? ingredients.filter(i => i.ingredient.toLowerCase().includes(normalized))
			: ingredients;
		const toShow = filtered.slice(0, 10);

		if (toShow.length === 0) {
			resultsContainer.addClass("hidden");
			return;
		}

		resultsContainer.removeClass("hidden");

		for (const ing of toShow) {
			const item = resultsContainer.createEl("div", { cls: "ingredient-result" });
			item.createEl("span", { cls: "ing-name", text: ing.ingredient.replace(/_/g, " ") });
			item.createEl("span", { cls: "ing-unit", text: ing.unit });
			item.addEventListener("click", () => {
				onSelect(ing);
				searchInput.value = "";
				resultsContainer.empty();
				resultsContainer.addClass("hidden");
				searchInput.focus();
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
}

export class AddSlotModal extends Modal {
	private defaultSlots: { name: string; suggestedTime: string }[];
	private onSave: (name: string, time: string) => Promise<void>;

	constructor(app: any, defaultSlots: { name: string; suggestedTime: string }[], onSave: (name: string, time: string) => Promise<void>) {
		super(app);
		this.defaultSlots = defaultSlots;
		this.onSave = onSave;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("add-slot-modal");
		contentEl.createEl("h2", { text: "Add Meal Slot" });

		const form = contentEl.createEl("div", { cls: "slot-form" });
		const presetGroup = form.createEl("div", { cls: "input-group" });
		presetGroup.createEl("label", { text: "Quick select" });
		const presetSelect = presetGroup.createEl("select") as HTMLSelectElement;
		presetSelect.createEl("option", { value: "", text: "-- Custom --" });
		for (const slot of this.defaultSlots) {
			presetSelect.createEl("option", { value: slot.name, text: `${slot.name} (${slot.suggestedTime})` });
		}

		const nameGroup = form.createEl("div", { cls: "input-group" });
		nameGroup.createEl("label", { text: "Slot name *" });
		const nameInput = nameGroup.createEl("input", { type: "text" }) as HTMLInputElement;

		const timeGroup = form.createEl("div", { cls: "input-group" });
		timeGroup.createEl("label", { text: "Planned time" });
		const timeInput = timeGroup.createEl("input", { type: "time" }) as HTMLInputElement;

		presetSelect.addEventListener("change", () => {
			const selected = this.defaultSlots.find(s => s.name === presetSelect.value);
			if (selected) {
				nameInput.value = selected.name;
				timeInput.value = selected.suggestedTime;
			}
		});

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		const saveBtn = actions.createEl("button", { cls: "mod-cta", text: "Add Slot" });
		saveBtn.addEventListener("click", async () => {
			if (!nameInput.value.trim()) {
				new Notice("Slot name is required");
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

export class AddMealEntryModal extends Modal {
	constructor(
		app: any,
		private onSave: (name: string) => Promise<void>
	) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("add-meal-entry-modal");
		contentEl.createEl("h2", { text: "Add Meal" });
		contentEl.createEl("p", {
			cls: "modal-hint",
			text: "Group ingredients under one name (e.g. Whey shake). Add ingredients after creating."
		});

		const form = contentEl.createEl("div", { cls: "input-group" });
		form.createEl("label", { text: "Meal name" });
		const nameInput = form.createEl("input", { type: "text" }) as HTMLInputElement;
		nameInput.placeholder = "e.g., Whey shake, Breakfast";

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		actions.createEl("button", { cls: "mod-cta", text: "Add meal" }).addEventListener("click", async () => {
			if (!nameInput.value.trim()) {
				new Notice("Meal name is required");
				return;
			}
			await this.onSave(nameInput.value.trim());
			this.close();
		});
		actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
		nameInput.addEventListener("keydown", (e) => {
			if (e.key === "Enter") actions.querySelector(".mod-cta")?.dispatchEvent(new Event("click"));
		});
		nameInput.focus();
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

export class TemplatePickerModal extends Modal {
	constructor(
		app: any,
		private templates: MealTemplate[],
		private onPick: (template: MealTemplate) => Promise<void>,
		private onCreateMeal?: () => void,
		private onOpenBrowser?: () => void
	) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("template-picker-modal");
		contentEl.createEl("h2", { text: "Add from Template" });

		const links = contentEl.createEl("div", { cls: "template-picker-links" });
		if (this.onOpenBrowser) {
			links.createEl("button", { cls: "template-picker-link", text: "Open template browser →" })
				.addEventListener("click", () => {
					this.close();
					this.onOpenBrowser?.();
				});
		}

		if (this.templates.length === 0) {
			contentEl.createEl("p", {
				cls: "modal-hint",
				text: "No templates yet. Open the template browser to create meals in advance."
			});
			if (this.onCreateMeal) {
				contentEl.createEl("button", { cls: "mod-cta", text: "+ Create meal instead" })
					.addEventListener("click", () => {
						this.close();
						this.onCreateMeal?.();
					});
			}
			return;
		}

		const list = contentEl.createEl("div", { cls: "template-list" });
		for (const template of this.templates) {
			const item = list.createEl("div", { cls: "template-item" });
			item.createEl("span", { cls: "template-name", text: template.name });
			const partsLabel = template.parts
				.map(p => p.ingredient.replace(/_/g, " "))
				.join(", ");
			item.createEl("span", { cls: "template-parts", text: partsLabel || `${template.parts.length} ingredients` });
			item.addEventListener("click", async () => {
				await this.onPick(template);
				this.close();
			});
		}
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
		targetGroup.createEl("label", { text: "Target slot" });
		const select = targetGroup.createEl("select") as HTMLSelectElement;
		for (const slot of this.plannedSlots) {
			select.createEl("option", { value: slot.id, text: `${slot.name}${slot.plannedTime ? " (~" + slot.plannedTime + ")" : ""}` });
		}
		select.createEl("option", { value: "__new__", text: "+ New slot" });

		const newNameGroup = form.createEl("div", { cls: "input-group hidden" });
		newNameGroup.createEl("label", { text: "New slot name" });
		const newNameInput = newNameGroup.createEl("input", { type: "text" }) as HTMLInputElement;

		select.addEventListener("change", () => {
			if (select.value === "__new__") newNameGroup.removeClass("hidden");
			else newNameGroup.addClass("hidden");
		});

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		actions.createEl("button", { cls: "mod-cta", text: "Move" }).addEventListener("click", async () => {
			if (select.value === "__new__") {
				await this.onMove("new", newNameInput.value.trim() || "New slot");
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

	constructor(
		app: any,
		private slot: MealSlot,
		private entry: SlotEntry,
		private ingredients: Ingredient[],
		private inventoryLots: InventoryLot[],
		private dayPlan: DayPlan,
		partIndex?: number,
		private onSave?: (plan: DayPlan, lots: InventoryLot[], warnings: string[], updateInventory: boolean) => Promise<void>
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

		contentEl.createEl("h2", { text: `Log: ${this.entry.name}` });

		const form = contentEl.createEl("div", { cls: "log-form" });
		const timeGroup = form.createEl("div", { cls: "input-group" });
		timeGroup.createEl("label", { text: "Time eaten" });
		const timeInput = timeGroup.createEl("input", { type: "time" }) as HTMLInputElement;
		const now = new Date();
		timeInput.value = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

		if (this.logWholeMeal) {
			const remainingParts = this.entry.parts.filter(p => p.quantity > 0);
			form.createEl("p", { cls: "log-entry-hint", text: "All remaining ingredients in this meal will be logged." });
			const list = form.createEl("ul", { cls: "log-entry-parts-list" });
			for (const remaining of remainingParts) {
				list.createEl("li", {
					text: `${remaining.ingredient.replace(/_/g, " ")} · ${remaining.quantity} ${remaining.unit}`
				});
			}
		} else {
			const qtyGroup = form.createEl("div", { cls: "input-group" });
			qtyGroup.createEl("label", { text: "Quantity to log" });
			const qtyInput = qtyGroup.createEl("input", { type: "number" }) as HTMLInputElement;
			qtyInput.value = String(this.logQty);
			qtyInput.step = "0.1";
			qtyInput.max = String(maxQty);
			form.createEl("p", {
				cls: "log-entry-hint",
				text: `${part?.ingredient.replace(/_/g, " ")} · ${maxQty} ${part?.unit} remaining`
			});

			qtyInput.addEventListener("input", () => {
				this.logQty = Math.min(parseFloat(qtyInput.value) || 0, maxQty);
				this.renderInventoryPreview();
			});
		}

		contentEl.createEl("h3", { text: "Inventory" });
		const inventoryOptions = contentEl.createEl("div", { cls: "log-inventory-options" });
		const updateLabel = inventoryOptions.createEl("label", { cls: "log-inventory-toggle" });
		this.updateInventoryCheckbox = updateLabel.createEl("input", { type: "checkbox" }) as HTMLInputElement;
		this.updateInventoryCheckbox.checked = true;
		updateLabel.createSpan({ text: " Update inventory when logging" });
		this.updateInventoryCheckbox.addEventListener("change", () => this.renderInventoryPreview());

		this.inventoryPreviewEl = contentEl.createEl("div", { cls: "log-inventory-preview" });
		this.renderInventoryPreview();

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
				inventoryLots: this.inventoryLots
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

	private renderInventoryPreview() {
		if (!this.inventoryPreviewEl) return;
		this.inventoryPreviewEl.empty();

		if (!(this.updateInventoryCheckbox?.checked ?? true)) {
			this.inventoryPreviewEl.createEl("p", { cls: "log-inventory-muted", text: "Inventory will not be updated." });
			return;
		}

		const part = this.partIndex !== undefined ? this.entry.parts[this.partIndex] : this.entry.parts[0];
		if (!part && !this.logWholeMeal) return;

		const consumed = this.getPreviewConsumedParts();
		if (consumed.length === 0) return;

		const changes = previewEntryInventoryChanges(this.entry, this.ingredients, this.inventoryLots, consumed);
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
				row.createEl("td", { cls: "numeric-cell", text: `${change.before}${change.unit}` });
				row.createEl("td", { cls: "numeric-cell", text: `${change.after}${change.unit}` });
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
		private inventoryLots: InventoryLot[],
		private dayPlan: DayPlan,
		private onSave: (plan: DayPlan, lots: InventoryLot[], warnings: string[], updateInventory: boolean) => Promise<void>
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
		const now = new Date();
		timeInput.value = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

		const inventoryOptions = contentEl.createEl("div", { cls: "log-inventory-options" });
		const updateLabel = inventoryOptions.createEl("label", { cls: "log-inventory-toggle" });
		const updateCheckbox = updateLabel.createEl("input", { type: "checkbox" }) as HTMLInputElement;
		updateCheckbox.checked = true;
		updateLabel.createSpan({ text: " Update inventory when logging" });

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		actions.createEl("button", { cls: "mod-cta", text: "Log all remaining" }).addEventListener("click", async () => {
			const result = applyLogAllRemainingInSlot(
				this.dayPlan,
				this.slot.id,
				timeInput.value,
				updateCheckbox.checked,
				this.ingredients,
				this.inventoryLots
			);
			if (!result.logged) {
				result.warnings.forEach(w => new Notice(w, 6000));
				return;
			}
			await this.onSave(result.plan, result.inventoryLots, result.warnings, updateCheckbox.checked);
			this.close();
		});
		actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
	}

	onClose() {
		this.contentEl.empty();
	}
}

export class EditLogSlotModal extends Modal {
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
		contentEl.addClass("edit-slot-modal");
		contentEl.createEl("h2", { text: `Edit: ${this.slot.name}` });

		const form = contentEl.createEl("div", { cls: "edit-slot-form" });
		const metaRow = form.createEl("div", { cls: "form-row edit-slot-meta" });

		const nameGroup = metaRow.createEl("div", { cls: "input-group input-group-compact" });
		nameGroup.createEl("label", { text: "Name" });
		const nameInput = nameGroup.createEl("input", {
			type: "text",
			cls: "edit-slot-input-compact",
		}) as HTMLInputElement;
		nameInput.value = this.slot.name;

		const timeGroup = metaRow.createEl("div", { cls: "input-group input-group-compact" });
		timeGroup.createEl("label", { text: "Time" });
		const timeInput = timeGroup.createEl("input", {
			type: "time",
			cls: "edit-slot-input-compact",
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
			const deleteBtn = actions.createEl("button", { cls: "mod-warning", text: "Delete slot" });
			deleteBtn.addEventListener("click", async () => {
				if (!confirm(`Delete logged slot "${this.slot.name}"?`)) return;
				await this.onDelete!();
				this.close();
			});
		}
	}

	private renderEntriesEditor(container: HTMLElement) {
		container.empty();

		if (this.slot.entries.length === 0) {
			container.createEl("p", { cls: "edit-entry-empty", text: "No entries in this slot." });
			return;
		}

		for (const entry of this.slot.entries) {
			const entryEl = container.createEl("div", { cls: "edit-entry" });
			const entryHeader = entryEl.createEl("div", { cls: "edit-entry-header" });
			entryHeader.createEl("strong", { text: entry.name });
			mountDeleteButton(entryHeader, {
				label: "Remove entry from log",
				confirmMessage: `Remove "${entry.name}" from this log?`,
				onDelete: () => {
					this.slot.entries = this.slot.entries.filter(e => e.id !== entry.id);
					this.renderEntriesEditor(container);
				},
			});

			for (const part of entry.parts) {
				const row = entryEl.createEl("div", { cls: "edit-part" });
				const ingredient = this.ingredients.find(i => i.ingredient === part.ingredient);
				const displayName = ingredient
					? getIngredientDisplayName(ingredient)
					: part.ingredient.replace(/_/g, " ");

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
