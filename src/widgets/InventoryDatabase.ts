import { Modal, Notice } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { parseInventoryCSV, formatInventoryCSV, type InventoryItem } from "../utils/inventory-csv";

function formatQuantity(value: number | null): string {
	if (value === null) return "—";
	if (Number.isInteger(value)) return String(value);
	return value.toFixed(1);
}

export class InventoryDatabase {
	private container: HTMLElement;
	private plugin: DietTrackerPlugin;
	private widgetEl: HTMLElement | null = null;
	private items: InventoryItem[] = [];
	private tableBody: HTMLElement | null = null;
	private searchInput: HTMLInputElement | null = null;
	private filteredItems: InventoryItem[] = [];

	constructor(container: HTMLElement, plugin: DietTrackerPlugin) {
		this.container = container;
		this.plugin = plugin;
	}

	private get inventoryFilePath(): string {
		return this.plugin.settings.inventoryFilePath;
	}

	async render() {
		this.widgetEl = this.container.createEl("div", { cls: "inventory-database" });
		
		await this.loadData();
		this.filteredItems = [...this.items];
		
		this.renderToolbar();
		this.renderTable();
	}

	private async loadData() {
		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.inventoryFilePath);
			if (file && "read" in this.plugin.app.vault) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.items = parseInventoryCSV(content);
			}
		} catch (e) {
			this.items = [];
		}
	}

	private renderToolbar() {
		if (!this.widgetEl) return;

		const toolbar = this.widgetEl.createEl("div", { cls: "inventory-toolbar" });

		const searchGroup = toolbar.createEl("div", { cls: "search-group" });
		this.searchInput = searchGroup.createEl("input", {
			type: "text",
			cls: "search-input",
			placeholder: "Search inventory..."
		}) as HTMLInputElement;
		
		this.searchInput.addEventListener("input", () => {
			this.filterItems();
		});

		const actions = toolbar.createEl("div", { cls: "toolbar-actions" });
		
		const addBtn = actions.createEl("button", { cls: "add-btn", text: "+ Add Item" });
		addBtn.addEventListener("click", () => this.openAddModal());

		const refreshBtn = actions.createEl("button", { cls: "refresh-btn", text: "↻" });
		refreshBtn.addEventListener("click", () => this.refresh());
	}

	private filterItems() {
		const query = this.searchInput?.value.toLowerCase() || "";
		
		if (!query) {
			this.filteredItems = [...this.items];
		} else {
			this.filteredItems = this.items.filter(item => 
				item.item.toLowerCase().includes(query) ||
				item.notes.toLowerCase().includes(query)
			);
		}
		
		this.renderTableBody();
	}

	private renderTable() {
		if (!this.widgetEl) return;

		const tableWrapper = this.widgetEl.createEl("div", { cls: "inventory-table-wrapper" });
		const table = tableWrapper.createEl("table", { cls: "inventory-table" });

		const thead = table.createEl("thead");
		const headerRow = thead.createEl("tr");
		
		const columns = [
			{ key: "item", label: "Item", width: "auto" },
			{ key: "quantity", label: "Qty", width: "80px" },
			{ key: "unit", label: "Unit", width: "100px" },
			{ key: "notes", label: "Notes", width: "250px" },
			{ key: "actions", label: "", width: "100px" }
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

		if (this.filteredItems.length === 0) {
			const emptyRow = this.tableBody.createEl("tr", { cls: "empty-row" });
			const emptyCell = emptyRow.createEl("td");
			emptyCell.setAttribute("colspan", "5");
			emptyCell.textContent = this.searchInput?.value 
				? "No items match your search" 
				: "No items in inventory. Click '+ Add Item' to get started.";
			return;
		}

		this.filteredItems.forEach((item) => {
			const row = this.createItemRow(item);
			this.tableBody?.appendChild(row);
		});
	}

	private createItemRow(item: InventoryItem): HTMLTableRowElement {
		const row = document.createElement("tr");
		row.className = "inventory-row";

		const createEditableCell = (
			value: string | number | null, 
			field: keyof InventoryItem,
			type: "text" | "number" = "text"
		) => {
			const isNumeric = type === "number";
			const td = row.createEl("td", { cls: `editable-cell${isNumeric ? " numeric-cell" : ""}` });
			const display = td.createEl("span", { cls: "cell-display" });
			display.textContent = isNumeric ? formatQuantity(value as number | null) : (value === null || value === "" ? "—" : String(value));
			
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
				await this.updateField(item, field, input.value, type);
				display.textContent = isNumeric 
					? formatQuantity(input.value ? parseFloat(input.value) : null)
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

		createEditableCell(item.item, "item", "text");
		createEditableCell(item.quantity, "quantity", "number");
		createEditableCell(item.unit, "unit", "text");

		const notesCell = row.createEl("td", { cls: "notes-cell" });
		const notesContent = notesCell.createEl("div", { cls: "notes-content" });
		
		if (item.notes) {
			const truncated = item.notes.length > 40 
				? item.notes.substring(0, 40) + "..." 
				: item.notes;
			notesContent.textContent = truncated;
			
			if (item.notes.length > 40) {
				notesContent.addClass("has-more");
				notesContent.setAttribute("title", item.notes);
			}
			
			notesContent.addEventListener("click", () => {
				this.openNotesModal(item);
			});
		} else {
			notesContent.textContent = "—";
			notesContent.addClass("empty-notes");
			notesContent.addEventListener("click", () => {
				this.openNotesModal(item);
			});
		}

		const actionsCell = row.createEl("td", { cls: "actions-cell" });
		
		const quickAddBtn = actionsCell.createEl("button", { cls: "quick-adjust-btn", text: "+" });
		quickAddBtn.setAttribute("title", "Add 1");
		quickAddBtn.addEventListener("click", async () => {
			await this.adjustQuantity(item, 1);
		});

		const quickSubBtn = actionsCell.createEl("button", { cls: "quick-adjust-btn", text: "−" });
		quickSubBtn.setAttribute("title", "Subtract 1");
		quickSubBtn.addEventListener("click", async () => {
			await this.adjustQuantity(item, -1);
		});

		const deleteBtn = actionsCell.createEl("button", { cls: "delete-row-btn", text: "×" });
		deleteBtn.setAttribute("title", "Delete item");
		deleteBtn.addEventListener("click", async () => {
			if (confirm(`Delete "${item.item}"?`)) {
				await this.deleteItem(item);
				new Notice(`Deleted ${item.item}`);
			}
		});

		return row;
	}

	private async adjustQuantity(item: InventoryItem, delta: number) {
		const index = this.items.findIndex(i => i.item === item.item);
		if (index === -1) return;

		const currentQty = this.items[index].quantity ?? 0;
		this.items[index].quantity = Math.max(0, currentQty + delta);

		await this.saveItems();
		this.filterItems();
	}

	private async updateField(
		item: InventoryItem, 
		field: keyof InventoryItem, 
		value: string,
		type: "text" | "number"
	) {
		const index = this.items.findIndex(i => i.item === item.item);
		if (index === -1) return;

		if (type === "number") {
			(this.items[index] as any)[field] = value ? parseFloat(value) : null;
		} else {
			(this.items[index] as any)[field] = value;
		}

		await this.saveItems();
	}

	private openNotesModal(item: InventoryItem) {
		const modal = new InventoryNotesModal(this.plugin.app, item, async (newNotes) => {
			const index = this.items.findIndex(i => i.item === item.item);
			if (index !== -1) {
				this.items[index].notes = newNotes;
				await this.saveItems();
				this.filterItems();
				new Notice("Notes updated");
			}
		});
		modal.open();
	}

	private openAddModal() {
		const modal = new AddInventoryItemModal(this.plugin.app, async (newItem) => {
			this.items.push(newItem);
			this.items.sort((a, b) => a.item.localeCompare(b.item));
			await this.saveItems();
			this.filterItems();
			new Notice(`Added ${newItem.item}`);
		});
		modal.open();
	}

	private async deleteItem(item: InventoryItem) {
		this.items = this.items.filter(i => i.item !== item.item);
		await this.saveItems();
		this.filterItems();
	}

	private async saveItems() {
		const csvContent = formatInventoryCSV(this.items);
		const file = this.plugin.app.vault.getAbstractFileByPath(this.inventoryFilePath);
		if (file) {
			await this.plugin.app.vault.modify(file as any, csvContent);
		} else {
			await this.ensureDirectoryExists(this.inventoryFilePath);
			await this.plugin.app.vault.create(this.inventoryFilePath, csvContent);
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
		this.filterItems();
		new Notice("Inventory refreshed");
	}

	destroy() {
		if (this.widgetEl) {
			this.widgetEl.remove();
		}
	}
}

class InventoryNotesModal extends Modal {
	private item: InventoryItem;
	private onSave: (notes: string) => Promise<void>;
	private isEditMode: boolean = false;

	constructor(app: any, item: InventoryItem, onSave: (notes: string) => Promise<void>) {
		super(app);
		this.item = item;
		this.onSave = onSave;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("inventory-notes-modal");
		this.renderViewMode();
	}

	private renderViewMode() {
		const { contentEl } = this;
		contentEl.empty();
		this.isEditMode = false;

		contentEl.createEl("h2", { text: this.item.item });
		
		const info = contentEl.createEl("div", { cls: "item-info" });
		info.createEl("span", { text: `${formatQuantity(this.item.quantity)} ${this.item.unit}` });

		const notesSection = contentEl.createEl("div", { cls: "notes-section" });
		notesSection.createEl("h3", { text: "Notes" });
		
		const notesText = notesSection.createEl("div", { cls: "notes-text" });
		notesText.textContent = this.item.notes || "No notes yet.";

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

		contentEl.createEl("h2", { text: `Edit Notes: ${this.item.item}` });

		const textarea = contentEl.createEl("textarea", { cls: "notes-textarea" }) as HTMLTextAreaElement;
		textarea.value = this.item.notes;
		textarea.rows = 6;
		textarea.placeholder = "Enter notes (e.g., bought 2026-05-14, half used)...";

		const actions = contentEl.createEl("div", { cls: "modal-actions" });

		const saveBtn = actions.createEl("button", { cls: "mod-cta", text: "Save" });
		saveBtn.addEventListener("click", async () => {
			await this.onSave(textarea.value);
			this.item.notes = textarea.value;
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

class AddInventoryItemModal extends Modal {
	private onSave: (item: InventoryItem) => Promise<void>;

	constructor(app: any, onSave: (item: InventoryItem) => Promise<void>) {
		super(app);
		this.onSave = onSave;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("add-inventory-modal");

		contentEl.createEl("h2", { text: "Add Inventory Item" });

		const form = contentEl.createEl("div", { cls: "add-inventory-form" });

		const row1 = form.createEl("div", { cls: "form-row" });
		
		const nameGroup = row1.createEl("div", { cls: "input-group" });
		nameGroup.createEl("label", { text: "Item Name *" });
		const nameInput = nameGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		nameInput.placeholder = "e.g., avocados";

		const row2 = form.createEl("div", { cls: "form-row three-col" });

		const qtyGroup = row2.createEl("div", { cls: "input-group" });
		qtyGroup.createEl("label", { text: "Quantity" });
		const qtyInput = qtyGroup.createEl("input", { type: "number" }) as HTMLInputElement;
		qtyInput.step = "0.1";
		qtyInput.placeholder = "3";

		const unitGroup = row2.createEl("div", { cls: "input-group" });
		unitGroup.createEl("label", { text: "Unit" });
		const unitInput = unitGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		unitInput.placeholder = "e.g., medium, kg, pack";

		const notesGroup = form.createEl("div", { cls: "input-group full-width" });
		notesGroup.createEl("label", { text: "Notes" });
		const notesInput = notesGroup.createEl("textarea") as HTMLTextAreaElement;
		notesInput.rows = 2;
		notesInput.placeholder = "e.g., bought 2026-05-14, opened";

		const actions = contentEl.createEl("div", { cls: "modal-actions" });

		const saveBtn = actions.createEl("button", { cls: "mod-cta", text: "Add Item" });
		saveBtn.addEventListener("click", async () => {
			if (!nameInput.value.trim()) {
				new Notice("Item name is required");
				return;
			}

			const newItem: InventoryItem = {
				item: nameInput.value.trim(),
				quantity: qtyInput.value ? parseFloat(qtyInput.value) : null,
				unit: unitInput.value.trim(),
				notes: notesInput.value
			};

			await this.onSave(newItem);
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
