import { Modal, Notice } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { 
	type DayPlan, type MealSlot, type Meal, type MealPart, type MealTemplate, type MealTemplatesData,
	type DayType, type StoredTargets,
	createEmptyDayPlan, createMealSlot, createMeal, createMealPart,
	parseDayPlan, formatDayPlan, parseMealTemplates, formatMealTemplates,
	mealFromTemplate, generateId
} from "../utils/meals-json";
import { parseIngredientsCSV, type Ingredient } from "../utils/ingredients-csv";
import { parseInventoryCSV, formatInventoryCSV, type InventoryItem } from "../utils/inventory-csv";
import { 
	calculatePartMacros, calculateMealMacros, calculateSlotMacros, calculateDayTotals,
	formatMacroValue, type Macros, emptyMacros
} from "../utils/macro-calculator";
import { type MacroTargets, type MacroTarget } from "../settings";
import { 
	type TargetPhase, parseTargetsCSV, findActiveTargets, findActivePhase, createDefaultTargetPhases 
} from "../utils/targets-csv";

export class MealPlanner {
	private container: HTMLElement;
	private plugin: DietTrackerPlugin;
	private widgetEl: HTMLElement | null = null;
	
	private currentDate: Date = new Date();
	private dayPlan: DayPlan | null = null;
	private ingredients: Ingredient[] = [];
	private inventory: InventoryItem[] = [];
	private templates: MealTemplatesData = { templates: [] };
	private targetPhases: TargetPhase[] = [];

	private fileWatcherRef: any = null;
	private refreshTimeout: NodeJS.Timeout | null = null;

	constructor(container: HTMLElement, plugin: DietTrackerPlugin) {
		this.container = container;
		this.plugin = plugin;
	}

	private get mealsBasePath(): string {
		return this.plugin.settings.mealsBasePath;
	}

	private get mealTemplatesPath(): string {
		return this.plugin.settings.mealTemplatesPath;
	}

	private get ingredientsFilePath(): string {
		return this.plugin.settings.ingredientsFilePath;
	}

	private get inventoryFilePath(): string {
		return this.plugin.settings.inventoryFilePath;
	}

	private getDateString(date: Date): string {
		return date.toISOString().split("T")[0];
	}

	private getDayPlanPath(date: Date): string {
		return `${this.mealsBasePath}/${this.getDateString(date)}.json`;
	}

	async render() {
		this.widgetEl = this.container.createEl("div", { cls: "meal-planner" });
		
		await this.loadAllData();
		this.renderContent();
		this.registerFileWatcher();
	}

	private registerFileWatcher() {
		this.fileWatcherRef = this.plugin.app.vault.on("modify", (file) => {
			const relevantPaths = [
				this.getDayPlanPath(this.currentDate),
				this.ingredientsFilePath,
				this.inventoryFilePath,
				this.plugin.settings.targetsFilePath,
				this.mealTemplatesPath
			];
			
			if (relevantPaths.some(p => file.path === p)) {
				this.debouncedRefresh();
			}
		});
		
		this.plugin.registerEvent(this.fileWatcherRef);
	}

	private debouncedRefresh() {
		if (this.refreshTimeout) {
			clearTimeout(this.refreshTimeout);
		}
		this.refreshTimeout = setTimeout(async () => {
			await this.loadAllData();
			this.renderContent();
		}, 300);
	}

	private async loadAllData() {
		await Promise.all([
			this.loadDayPlan(),
			this.loadIngredients(),
			this.loadInventory(),
			this.loadTemplates(),
			this.loadTargetPhases()
		]);
	}

	private async loadDayPlan() {
		try {
			const path = this.getDayPlanPath(this.currentDate);
			const file = this.plugin.app.vault.getAbstractFileByPath(path);
			if (file) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.dayPlan = parseDayPlan(content);
			} else {
				this.dayPlan = null;
			}
		} catch {
			this.dayPlan = null;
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

	private async loadInventory() {
		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.inventoryFilePath);
			if (file) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.inventory = parseInventoryCSV(content);
			}
		} catch {
			this.inventory = [];
		}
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

	private async loadTargetPhases() {
		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.plugin.settings.targetsFilePath);
			if (file) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.targetPhases = parseTargetsCSV(content);
			} else {
				this.targetPhases = [];
			}
		} catch {
			this.targetPhases = [];
		}
	}

	private getTargetsForDate(date: string, dayType: DayType): MacroTargets {
		const fromPhases = findActiveTargets(this.targetPhases, date, dayType);
		if (fromPhases) return fromPhases;
		
		return dayType === "training" 
			? this.plugin.settings.trainingDayTargets 
			: this.plugin.settings.restDayTargets;
	}

	private getPhaseForDate(date: string): string | null {
		return findActivePhase(this.targetPhases, date);
	}

	private async saveDayPlan() {
		if (!this.dayPlan) return;
		
		const path = this.getDayPlanPath(this.currentDate);
		const content = formatDayPlan(this.dayPlan);
		
		const file = this.plugin.app.vault.getAbstractFileByPath(path);
		if (file) {
			await this.plugin.app.vault.modify(file as any, content);
		} else {
			await this.ensureDirectoryExists(path);
			await this.plugin.app.vault.create(path, content);
		}
	}

	private async saveInventory() {
		const content = formatInventoryCSV(this.inventory);
		const file = this.plugin.app.vault.getAbstractFileByPath(this.inventoryFilePath);
		if (file) {
			await this.plugin.app.vault.modify(file as any, content);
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
		this.renderLogSection();
		this.renderTotalsSection();
		this.renderPlanSection();
	}

	private renderHeader() {
		if (!this.widgetEl) return;

		const header = this.widgetEl.createEl("div", { cls: "planner-header" });

		const topRow = header.createEl("div", { cls: "header-top-row" });

		const nav = topRow.createEl("div", { cls: "date-nav" });
		
		const prevBtn = nav.createEl("button", { cls: "nav-btn", text: "◀" });
		prevBtn.addEventListener("click", () => this.changeDate(-1));

		const dateDisplay = nav.createEl("span", { cls: "date-display" });
		dateDisplay.textContent = this.currentDate.toLocaleDateString("en-GB", {
			weekday: "long",
			day: "numeric",
			month: "long",
			year: "numeric"
		});

		const nextBtn = nav.createEl("button", { cls: "nav-btn", text: "▶" });
		nextBtn.addEventListener("click", () => this.changeDate(1));

		const dayTypeToggle = topRow.createEl("div", { cls: "day-type-toggle" });
		const currentDayType = this.dayPlan?.dayType || "rest";
		
		const restBtn = dayTypeToggle.createEl("button", { 
			cls: `day-type-btn ${currentDayType === "rest" ? "active" : ""}`,
			text: "Rest" 
		});
		restBtn.addEventListener("click", () => this.setDayType("rest"));
		
		const trainingBtn = dayTypeToggle.createEl("button", { 
			cls: `day-type-btn ${currentDayType === "training" ? "active" : ""}`,
			text: "Training" 
		});
		trainingBtn.addEventListener("click", () => this.setDayType("training"));

		const currentPhase = this.getPhaseForDate(this.getDateString(this.currentDate));
		if (currentPhase) {
			topRow.createEl("span", { cls: "current-phase", text: currentPhase });
		}

		const actions = header.createEl("div", { cls: "header-actions" });

		const refreshBtn = actions.createEl("button", { cls: "action-btn", text: "↻" });
		refreshBtn.setAttribute("title", "Reload all data (ingredients, inventory, templates)");
		refreshBtn.addEventListener("click", () => this.refresh());

		const exportBtn = actions.createEl("button", { cls: "action-btn", text: "Export MD" });
		exportBtn.addEventListener("click", () => this.exportMarkdown());

		const addSlotBtn = actions.createEl("button", { cls: "action-btn primary", text: "+ Slot" });
		addSlotBtn.addEventListener("click", () => this.openAddSlotModal());
	}

	private async setDayType(dayType: DayType) {
		if (!this.dayPlan) {
			this.dayPlan = createEmptyDayPlan(this.getDateString(this.currentDate), dayType);
		} else {
			this.dayPlan.dayType = dayType;
		}
		await this.saveDayPlan();
		this.renderContent();
	}

	async refresh() {
		await this.loadAllData();
		this.renderContent();
		new Notice(`Reloaded: ${this.ingredients.length} ingredients, ${this.inventory.length} inventory items`);
	}

	private async changeDate(delta: number) {
		this.currentDate = new Date(this.currentDate);
		this.currentDate.setDate(this.currentDate.getDate() + delta);
		await this.loadDayPlan();
		this.renderContent();
	}

	private renderLogSection() {
		if (!this.widgetEl) return;

		const section = this.widgetEl.createEl("div", { cls: "planner-section log-section" });
		section.createEl("h2", { text: "Log" });

		const loggedSlots = (this.dayPlan?.slots.filter(s => s.status === "logged") || [])
			.sort((a, b) => this.compareSlotTimes(a.loggedAt, b.loggedAt));

		if (loggedSlots.length === 0) {
			section.createEl("div", { cls: "empty-message", text: "No meals logged yet today" });
			return;
		}

		for (const slot of loggedSlots) {
			this.renderLoggedSlot(section, slot);
		}
	}

	private renderLoggedSlot(container: HTMLElement, slot: MealSlot) {
		const slotEl = container.createEl("div", { cls: "slot-card logged" });

		const slotHeader = slotEl.createEl("div", { cls: "slot-header" });
		slotHeader.createEl("span", { cls: "slot-name", text: `${slot.name} (${slot.loggedAt || "?"})` });
		
		const editBtn = slotHeader.createEl("button", { cls: "slot-action-btn", text: "edit" });
		editBtn.addEventListener("click", () => this.openEditSlotModal(slot));

		for (const meal of slot.meals) {
			if (!meal.show) continue;
			this.renderMeal(slotEl, meal, true);
		}

		const slotMacros = calculateSlotMacros(slot, this.ingredients, true);
		this.renderMacroRow(slotEl, "Subtotal", slotMacros, "slot-subtotal");
	}

	private renderMeal(container: HTMLElement, meal: Meal, isLogged: boolean = false) {
		const mealEl = container.createEl("div", { cls: "meal-item" });

		const mealHeader = mealEl.createEl("div", { cls: "meal-header" });
		mealHeader.createEl("span", { cls: "meal-name", text: meal.name });

		const table = mealEl.createEl("table", { cls: "macros-table" });
		
		const thead = table.createEl("thead");
		const headerRow = thead.createEl("tr");
		headerRow.createEl("th", { text: "Ingredient", cls: "col-ingredient" });
		headerRow.createEl("th", { text: "kcal", cls: "col-macro" });
		headerRow.createEl("th", { text: "P", cls: "col-macro", attr: { title: "Protein (g)" } });
		headerRow.createEl("th", { text: "F", cls: "col-macro", attr: { title: "Fat (g)" } });
		headerRow.createEl("th", { text: "C", cls: "col-macro", attr: { title: "Carbs (g)" } });
		headerRow.createEl("th", { text: "Fb", cls: "col-macro", attr: { title: "Fiber (g)" } });
		if (!isLogged) {
			headerRow.createEl("th", { text: "", cls: "col-status" });
		}

		const tbody = table.createEl("tbody");
		for (const part of meal.parts) {
			this.renderPartRow(tbody, part, !isLogged);
		}

		const mealMacros = calculateMealMacros(meal, this.ingredients);
		this.renderMacroTableRow(tbody, "Subtotal", mealMacros, "meal-subtotal-row", !isLogged);
	}

	private renderPartRow(tbody: HTMLElement, part: MealPart, showInventoryWarning: boolean = true) {
		const row = tbody.createEl("tr", { cls: "part-row" });

		const ingredient = this.ingredients.find(i => i.ingredient === part.ingredient);
		const displayName = ingredient?.ingredient || part.ingredient;
		
		row.createEl("td", { 
			cls: "col-ingredient", 
			text: `${part.quantity}${part.unit ? " " + part.unit : "×"} ${displayName}` 
		});

		const macros = calculatePartMacros(part, this.ingredients);
		if (macros) {
			row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.kcal, 0) });
			row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.protein) });
			row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.fat) });
			row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.carbs) });
			row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.fiber) });
		} else {
			row.createEl("td", { cls: "col-macro unknown", text: "?" });
			row.createEl("td", { cls: "col-macro unknown", text: "?" });
			row.createEl("td", { cls: "col-macro unknown", text: "?" });
			row.createEl("td", { cls: "col-macro unknown", text: "?" });
			row.createEl("td", { cls: "col-macro unknown", text: "?" });
		}

		if (showInventoryWarning) {
			const statusCell = row.createEl("td", { cls: "col-status" });
			const inventoryItem = this.inventory.find(i => 
				i.item.toLowerCase().includes(part.ingredient.toLowerCase()) ||
				part.ingredient.toLowerCase().includes(i.item.toLowerCase())
			);
			if (!inventoryItem || (inventoryItem.quantity ?? 0) <= 0) {
				const warning = statusCell.createEl("span", { cls: "inventory-warning", text: "(!)" });
				warning.setAttribute("title", `No ${part.ingredient} in inventory`);
			}
		}
	}

	private renderMacroTableRow(tbody: HTMLElement, label: string, macros: Macros, cls: string, includeStatus: boolean = true) {
		const row = tbody.createEl("tr", { cls });
		row.createEl("td", { cls: "col-ingredient subtotal-label", text: label });
		row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.kcal, 0) });
		row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.protein) });
		row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.fat) });
		row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.carbs) });
		row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.fiber) });
		if (includeStatus) {
			row.createEl("td", { cls: "col-status" });
		}
	}

	private renderMacroRow(container: HTMLElement, label: string, macros: Macros, cls: string) {
		const table = container.createEl("table", { cls: `macros-table ${cls}` });
		const tbody = table.createEl("tbody");
		this.renderMacroTableRow(tbody, label, macros, "subtotal-row");
	}

	private renderTotalsSection() {
		if (!this.widgetEl) return;

		const section = this.widgetEl.createEl("div", { cls: "planner-section totals-section" });
		section.createEl("h2", { text: "Totals" });

		this.renderTotalsGrid(section, true);
	}

	private renderTotalsGrid(container: HTMLElement, includeEaten: boolean) {
		const plan = this.dayPlan || createEmptyDayPlan(this.getDateString(this.currentDate));
		const { eaten, projected } = calculateDayTotals(plan, this.ingredients);
		
		const dayType = plan.dayType || "rest";
		const dateStr = this.getDateString(this.currentDate);
		const targets = this.getTargetsForDate(dateStr, dayType);
		const currentPhase = this.getPhaseForDate(dateStr);

		const totalsGrid = container.createEl("div", { cls: "totals-grid" });

		const headerRow = totalsGrid.createEl("div", { cls: "totals-row header" });
		headerRow.createEl("span", { text: "" });
		headerRow.createEl("span", { text: "kcal" });
		headerRow.createEl("span", { text: "Protein" });
		headerRow.createEl("span", { text: "Fat" });
		headerRow.createEl("span", { text: "Carbs" });
		headerRow.createEl("span", { text: "Fiber" });

		if (includeEaten) {
			const eatenRow = totalsGrid.createEl("div", { cls: "totals-row eaten" });
			eatenRow.createEl("span", { text: "Eaten" });
			eatenRow.createEl("span", { text: formatMacroValue(eaten.kcal, 0) });
			eatenRow.createEl("span", { text: formatMacroValue(eaten.protein) + "g" });
			eatenRow.createEl("span", { text: formatMacroValue(eaten.fat) + "g" });
			eatenRow.createEl("span", { text: formatMacroValue(eaten.carbs) + "g" });
			eatenRow.createEl("span", { text: formatMacroValue(eaten.fiber) + "g" });
		}

		const projectedRow = totalsGrid.createEl("div", { cls: "totals-row projected" });
		projectedRow.createEl("span", { text: "Projected" });
		projectedRow.createEl("span", { text: formatMacroValue(projected.kcal, 0) });
		projectedRow.createEl("span", { text: formatMacroValue(projected.protein) + "g" });
		projectedRow.createEl("span", { text: formatMacroValue(projected.fat) + "g" });
		projectedRow.createEl("span", { text: formatMacroValue(projected.carbs) + "g" });
		projectedRow.createEl("span", { text: formatMacroValue(projected.fiber) + "g" });

		const targetRow = totalsGrid.createEl("div", { cls: "totals-row target" });
		targetRow.createEl("span", { text: "Target" });
		targetRow.createEl("span", { text: this.formatTarget(targets.kcal, "") });
		targetRow.createEl("span", { text: this.formatTarget(targets.protein, "g") });
		targetRow.createEl("span", { text: this.formatTarget(targets.fat, "g") });
		targetRow.createEl("span", { text: this.formatTarget(targets.carbs, "g") });
		targetRow.createEl("span", { text: this.formatTarget(targets.fiber, "g") });

		const remainingRow = totalsGrid.createEl("div", { cls: "totals-row remaining" });
		remainingRow.createEl("span", { text: "Remaining" });
		this.renderRemainingCell(remainingRow, projected.kcal, targets.kcal, "");
		this.renderRemainingCell(remainingRow, projected.protein, targets.protein, "g");
		this.renderRemainingCell(remainingRow, projected.fat, targets.fat, "g");
		this.renderRemainingCell(remainingRow, projected.carbs, targets.carbs, "g");
		this.renderRemainingCell(remainingRow, projected.fiber, targets.fiber, "g");
	}

	private formatTarget(target: MacroTarget, unit: string): string {
		if (target.max === null) {
			return `${target.min}+${unit}`;
		}
		if (target.min === target.max) {
			return `${target.min}${unit}`;
		}
		return `${target.min}-${target.max}${unit}`;
	}

	private renderRemainingCell(row: HTMLElement, current: number, target: MacroTarget, unit: string) {
		const remaining = target.min - current;
		const cell = row.createEl("span");
		
		let status: "good" | "warning" | "over" = "good";
		let displayValue: string;
		
		if (target.max === null) {
			if (current >= target.min) {
				displayValue = "✓";
				status = "good";
			} else {
				displayValue = `${formatMacroValue(remaining, unit === "" ? 0 : 1)}${unit}`;
				status = remaining > 0 ? "warning" : "good";
			}
		} else {
			if (current < target.min) {
				displayValue = `${formatMacroValue(remaining, unit === "" ? 0 : 1)}${unit}`;
				status = "warning";
			} else if (current > target.max) {
				const over = current - target.max;
				displayValue = `+${formatMacroValue(over, unit === "" ? 0 : 1)}${unit}`;
				status = "over";
			} else {
				displayValue = "✓";
				status = "good";
			}
		}
		
		cell.textContent = displayValue;
		cell.addClass(`remaining-${status}`);
	}

	private renderPlanSection() {
		if (!this.widgetEl) return;

		const section = this.widgetEl.createEl("div", { cls: "planner-section plan-section" });
		section.createEl("h2", { text: "Plan" });

		const plannedSlots = (this.dayPlan?.slots.filter(s => s.status === "planned") || [])
			.sort((a, b) => this.compareSlotTimes(a.plannedTime, b.plannedTime));

		if (plannedSlots.length === 0) {
			section.createEl("div", { cls: "empty-message", text: "No meals planned. Click '+ Slot' to add one." });
			return;
		}

		for (const slot of plannedSlots) {
			this.renderPlannedSlot(section, slot);
		}

		this.renderTotalsGrid(section, false);
	}

	private compareSlotTimes(a: string | undefined, b: string | undefined): number {
		const parseTime = (t: string | undefined): number => {
			if (!t) return 9999;
			const cleaned = t.replace(/[^0-9:]/g, "");
			const match = cleaned.match(/^(\d{1,2}):?(\d{2})?$/);
			if (!match) return 9999;
			const hours = parseInt(match[1], 10);
			const minutes = parseInt(match[2] || "0", 10);
			return hours * 60 + minutes;
		};
		return parseTime(a) - parseTime(b);
	}

	private renderPlannedSlot(container: HTMLElement, slot: MealSlot) {
		const slotEl = container.createEl("div", { cls: "slot-card planned" });

		const slotHeader = slotEl.createEl("div", { cls: "slot-header" });
		const timeDisplay = slot.plannedTime ? `~${slot.plannedTime.replace(/^~/, "")}` : "?";
		slotHeader.createEl("span", { cls: "slot-name", text: `${slot.name} (${timeDisplay})` });
		
		const slotActions = slotHeader.createEl("div", { cls: "slot-actions" });

		const addMealBtn = slotActions.createEl("button", { cls: "slot-action-btn", text: "+ meal" });
		addMealBtn.addEventListener("click", () => this.openAddMealModal(slot));

		const eatBtn = slotActions.createEl("button", { cls: "slot-action-btn primary", text: "✓ eat" });
		eatBtn.addEventListener("click", () => this.openLogSlotModal(slot));

		const deleteBtn = slotActions.createEl("button", { cls: "slot-action-btn danger", text: "×" });
		deleteBtn.addEventListener("click", () => this.deleteSlot(slot));

		for (const meal of slot.meals) {
			this.renderPlannedMeal(slotEl, slot, meal);
		}

		const slotMacros = calculateSlotMacros(slot, this.ingredients, true);
		this.renderMacroRow(slotEl, "Slot subtotal (shown)", slotMacros, "slot-subtotal");
	}

	private renderPlannedMeal(container: HTMLElement, slot: MealSlot, meal: Meal) {
		const mealEl = container.createEl("div", { cls: `meal-item ${meal.show ? "" : "hidden-meal"}` });

		const mealHeader = mealEl.createEl("div", { cls: "meal-header" });
		
		const checkbox = mealHeader.createEl("input", { type: "checkbox" }) as HTMLInputElement;
		checkbox.checked = meal.show;
		checkbox.addEventListener("change", () => this.toggleMealShow(slot, meal, checkbox.checked));

		mealHeader.createEl("span", { 
			cls: "meal-name", 
			text: `${meal.name}${meal.show ? "" : " (hidden)"}` 
		});

		const mealActions = mealHeader.createEl("div", { cls: "meal-actions" });
		
		const editBtn = mealActions.createEl("button", { cls: "meal-action-btn", text: "edit" });
		editBtn.addEventListener("click", () => this.openEditMealModal(slot, meal));

		const deleteBtn = mealActions.createEl("button", { cls: "meal-action-btn danger", text: "×" });
		deleteBtn.addEventListener("click", () => this.deleteMeal(slot, meal));

		const table = mealEl.createEl("table", { cls: "macros-table" });
		
		const thead = table.createEl("thead");
		const headerRow = thead.createEl("tr");
		headerRow.createEl("th", { text: "Ingredient", cls: "col-ingredient" });
		headerRow.createEl("th", { text: "kcal", cls: "col-macro" });
		headerRow.createEl("th", { text: "P", cls: "col-macro", attr: { title: "Protein (g)" } });
		headerRow.createEl("th", { text: "F", cls: "col-macro", attr: { title: "Fat (g)" } });
		headerRow.createEl("th", { text: "C", cls: "col-macro", attr: { title: "Carbs (g)" } });
		headerRow.createEl("th", { text: "Fb", cls: "col-macro", attr: { title: "Fiber (g)" } });
		headerRow.createEl("th", { text: "", cls: "col-status" });

		const tbody = table.createEl("tbody");
		for (const part of meal.parts) {
			this.renderPartRow(tbody, part, true);
		}

		const mealMacros = calculateMealMacros(meal, this.ingredients);
		this.renderMacroTableRow(tbody, "Subtotal", mealMacros, "meal-subtotal-row", true);
	}

	private async toggleMealShow(slot: MealSlot, meal: Meal, show: boolean) {
		meal.show = show;
		await this.saveDayPlan();
		this.renderContent();
	}

	private async deleteSlot(slot: MealSlot) {
		if (!this.dayPlan) return;
		if (!confirm(`Delete slot "${slot.name}"?`)) return;

		this.dayPlan.slots = this.dayPlan.slots.filter(s => s.id !== slot.id);
		await this.saveDayPlan();
		this.renderContent();
		new Notice(`Deleted slot: ${slot.name}`);
	}

	private async deleteMeal(slot: MealSlot, meal: Meal) {
		if (!confirm(`Delete meal "${meal.name}"?`)) return;

		slot.meals = slot.meals.filter(m => m.id !== meal.id);
		await this.saveDayPlan();
		this.renderContent();
		new Notice(`Deleted meal: ${meal.name}`);
	}

	private openAddSlotModal() {
		const modal = new AddSlotModal(this.plugin.app, this.plugin.settings.defaultSlots, async (name, time) => {
			if (!this.dayPlan) {
				this.dayPlan = createEmptyDayPlan(this.getDateString(this.currentDate));
			}
			const slot = createMealSlot(name, time);
			this.dayPlan.slots.push(slot);
			await this.saveDayPlan();
			this.renderContent();
			new Notice(`Added slot: ${name}`);
		});
		modal.open();
	}

	private openEditSlotModal(slot: MealSlot) {
		const modal = new EditSlotModal(
			this.plugin.app,
			slot,
			this.ingredients,
			async (updatedSlot) => {
				const index = this.dayPlan?.slots.findIndex(s => s.id === slot.id);
				if (index !== undefined && index >= 0 && this.dayPlan) {
					this.dayPlan.slots[index] = updatedSlot;
					await this.saveDayPlan();
					this.renderContent();
					new Notice(`Updated slot: ${updatedSlot.name}`);
				}
			}
		);
		modal.open();
	}

	private openAddMealModal(slot: MealSlot) {
		const modal = new AddMealModal(
			this.plugin.app, 
			this.ingredients, 
			this.templates.templates,
			async (meal) => {
				slot.meals.push(meal);
				await this.saveDayPlan();
				this.renderContent();
				new Notice(`Added meal: ${meal.name}`);
			}
		);
		modal.open();
	}

	private openEditMealModal(slot: MealSlot, meal: Meal) {
		const modal = new EditMealModal(
			this.plugin.app,
			meal,
			this.ingredients,
			async (updatedMeal) => {
				const index = slot.meals.findIndex(m => m.id === meal.id);
				if (index >= 0) {
					slot.meals[index] = updatedMeal;
					await this.saveDayPlan();
					this.renderContent();
					new Notice(`Updated meal: ${updatedMeal.name}`);
				}
			}
		);
		modal.open();
	}

	private openLogSlotModal(slot: MealSlot) {
		const modal = new LogSlotModal(
			this.plugin.app,
			slot,
			this.ingredients,
			this.inventory,
			async (loggedSlot, updatedInventory) => {
				const index = this.dayPlan?.slots.findIndex(s => s.id === slot.id);
				if (index !== undefined && index >= 0 && this.dayPlan) {
					this.dayPlan.slots[index] = loggedSlot;
					this.inventory = updatedInventory;
					
					this.snapshotTargets();
					
					await this.saveDayPlan();
					await this.saveInventory();
					this.renderContent();
					new Notice(`Logged: ${slot.name}`);
				}
			}
		);
		modal.open();
	}

	private snapshotTargets() {
		if (!this.dayPlan) return;
		
		const dateStr = this.getDateString(this.currentDate);
		const dayType = this.dayPlan.dayType || "rest";
		const targets = this.getTargetsForDate(dateStr, dayType);
		const phase = this.getPhaseForDate(dateStr);
		
		this.dayPlan.storedTargets = {
			phase: phase || "Unknown",
			kcal: targets.kcal,
			protein: targets.protein,
			fat: targets.fat,
			carbs: targets.carbs,
			fiber: targets.fiber
		};
	}

	private exportMarkdown() {
		const md = this.generateMarkdown();
		navigator.clipboard.writeText(md).then(() => {
			new Notice("Meal log copied to clipboard!");
		});
	}

	private generateMarkdown(): string {
		const dateStr = this.currentDate.toLocaleDateString("en-GB", {
			weekday: "long",
			day: "numeric",
			month: "long",
			year: "numeric"
		});

		const plan = this.dayPlan || createEmptyDayPlan(this.getDateString(this.currentDate));
		const dayType = plan.dayType === "training" ? "Training Day" : "Rest Day";

		let md = `# Meal Log - ${dateStr} (${dayType})\n\n`;

		const loggedSlots = plan.slots
			.filter(s => s.status === "logged")
			.sort((a, b) => this.compareSlotTimes(a.loggedAt, b.loggedAt));
		const plannedSlots = plan.slots
			.filter(s => s.status === "planned")
			.sort((a, b) => this.compareSlotTimes(a.plannedTime, b.plannedTime));
		
		if (loggedSlots.length > 0) {
			md += `## Logged\n\n`;
			for (const slot of loggedSlots) {
				md += `### ${slot.name} (${slot.loggedAt || "?"})\n`;
				md += this.generateSlotMarkdown(slot);
			}
		}

		if (plannedSlots.length > 0) {
			md += `## Plan\n\n`;
			for (const slot of plannedSlots) {
				const timeStr = slot.plannedTime ? ` (~${slot.plannedTime})` : "";
				md += `### ${slot.name}${timeStr}\n`;
				md += this.generateSlotMarkdown(slot);
			}
		}

		const { eaten, projected } = calculateDayTotals(plan, this.ingredients);

		md += `## Totals\n\n`;
		md += `| | kcal | Protein | Fat | Carbs | Fiber |\n`;
		md += `|---|---|---|---|---|---|\n`;
		md += `| **Eaten** | ${formatMacroValue(eaten.kcal, 0)} | ${formatMacroValue(eaten.protein)}g | ${formatMacroValue(eaten.fat)}g | ${formatMacroValue(eaten.carbs)}g | ${formatMacroValue(eaten.fiber)}g |\n`;
		md += `| **Projected** | ${formatMacroValue(projected.kcal, 0)} | ${formatMacroValue(projected.protein)}g | ${formatMacroValue(projected.fat)}g | ${formatMacroValue(projected.carbs)}g | ${formatMacroValue(projected.fiber)}g |\n`;

		return md;
	}

	private generateSlotMarkdown(slot: MealSlot): string {
		let md = "";
		
		for (const meal of slot.meals) {
			if (!meal.show) continue;
			md += `**${meal.name}**\n\n`;
			
			md += `| Ingredient | kcal | P | F | C | Fb |\n`;
			md += `|---|---:|---:|---:|---:|---:|\n`;
			
			for (const part of meal.parts) {
				const macros = calculatePartMacros(part, this.ingredients);
				const name = `${part.quantity}${part.unit ? " " + part.unit : "×"} ${part.ingredient}`;
				if (macros) {
					md += `| ${name} | ${formatMacroValue(macros.kcal, 0)} | ${formatMacroValue(macros.protein)} | ${formatMacroValue(macros.fat)} | ${formatMacroValue(macros.carbs)} | ${formatMacroValue(macros.fiber)} |\n`;
				} else {
					md += `| ${name} | ? | ? | ? | ? | ? |\n`;
				}
			}
			
			const mealMacros = calculateMealMacros(meal, this.ingredients);
			md += `| **Subtotal** | **${formatMacroValue(mealMacros.kcal, 0)}** | **${formatMacroValue(mealMacros.protein)}** | **${formatMacroValue(mealMacros.fat)}** | **${formatMacroValue(mealMacros.carbs)}** | **${formatMacroValue(mealMacros.fiber)}** |\n`;
			md += "\n";
		}
		
		return md;
	}

	destroy() {
		if (this.refreshTimeout) {
			clearTimeout(this.refreshTimeout);
		}
		if (this.fileWatcherRef) {
			this.plugin.app.vault.offref(this.fileWatcherRef);
		}
		if (this.widgetEl) {
			this.widgetEl.remove();
		}
	}
}

class AddSlotModal extends Modal {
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
		nameInput.placeholder = "e.g., Lunch";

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

		const cancelBtn = actions.createEl("button", { text: "Cancel" });
		cancelBtn.addEventListener("click", () => this.close());
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class AddMealModal extends Modal {
	private ingredients: Ingredient[];
	private templates: MealTemplate[];
	private onSave: (meal: Meal) => Promise<void>;
	private parts: MealPart[] = [];

	constructor(app: any, ingredients: Ingredient[], templates: MealTemplate[], onSave: (meal: Meal) => Promise<void>) {
		super(app);
		this.ingredients = ingredients;
		this.templates = templates;
		this.onSave = onSave;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("add-meal-modal");

		contentEl.createEl("h2", { text: "Add Meal" });

		const tabs = contentEl.createEl("div", { cls: "meal-tabs" });
		const fromScratchTab = tabs.createEl("button", { cls: "tab-btn active", text: "From Scratch" });
		const fromTemplateTab = tabs.createEl("button", { cls: "tab-btn", text: "From Template" });

		const scratchContent = contentEl.createEl("div", { cls: "tab-content active" });
		const templateContent = contentEl.createEl("div", { cls: "tab-content hidden" });

		fromScratchTab.addEventListener("click", () => {
			fromScratchTab.addClass("active");
			fromTemplateTab.removeClass("active");
			scratchContent.removeClass("hidden");
			templateContent.addClass("hidden");
		});

		fromTemplateTab.addEventListener("click", () => {
			fromTemplateTab.addClass("active");
			fromScratchTab.removeClass("active");
			templateContent.removeClass("hidden");
			scratchContent.addClass("hidden");
		});

		this.renderScratchContent(scratchContent);
		this.renderTemplateContent(templateContent);
	}

	private renderScratchContent(container: HTMLElement) {
		const form = container.createEl("div", { cls: "meal-form" });

		const nameGroup = form.createEl("div", { cls: "input-group" });
		nameGroup.createEl("label", { text: "Meal name *" });
		const nameInput = nameGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		nameInput.placeholder = "e.g., Breakfast";

		const partsSection = form.createEl("div", { cls: "parts-section" });
		partsSection.createEl("label", { text: "Ingredients" });
		
		const partsContainer = partsSection.createEl("div", { cls: "parts-list" });
		
		const addPartBtn = partsSection.createEl("button", { cls: "add-part-btn", text: "+ Add Ingredient" });
		addPartBtn.addEventListener("click", () => {
			this.openAddPartModal((part) => {
				this.parts.push(part);
				this.renderPartsList(partsContainer);
			});
		});

		const actions = container.createEl("div", { cls: "modal-actions" });

		const saveBtn = actions.createEl("button", { cls: "mod-cta", text: "Add Meal" });
		saveBtn.addEventListener("click", async () => {
			if (!nameInput.value.trim()) {
				new Notice("Meal name is required");
				return;
			}
			const meal = createMeal(nameInput.value.trim(), this.parts);
			await this.onSave(meal);
			this.close();
		});

		const cancelBtn = actions.createEl("button", { text: "Cancel" });
		cancelBtn.addEventListener("click", () => this.close());
	}

	private renderPartsList(container: HTMLElement) {
		container.empty();
		
		if (this.parts.length === 0) {
			container.createEl("div", { cls: "empty-parts", text: "No ingredients added yet" });
			return;
		}

		for (let i = 0; i < this.parts.length; i++) {
			const part = this.parts[i];
			const partEl = container.createEl("div", { cls: "part-item" });
			partEl.createEl("span", { text: `${part.quantity} ${part.unit} ${part.ingredient}` });
			
			const removeBtn = partEl.createEl("button", { cls: "remove-part-btn", text: "×" });
			removeBtn.addEventListener("click", () => {
				this.parts.splice(i, 1);
				this.renderPartsList(container);
			});
		}
	}

	private openAddPartModal(onAdd: (part: MealPart) => void) {
		const modal = new AddPartModal(this.app, this.ingredients, onAdd);
		modal.open();
	}

	private renderTemplateContent(container: HTMLElement) {
		if (this.templates.length === 0) {
			container.createEl("div", { cls: "empty-templates", text: "No meal templates saved yet" });
			return;
		}

		const list = container.createEl("div", { cls: "template-list" });
		
		for (const template of this.templates) {
			const item = list.createEl("div", { cls: "template-item" });
			item.createEl("span", { cls: "template-name", text: template.name });
			item.createEl("span", { cls: "template-parts", text: `${template.parts.length} ingredients` });
			
			item.addEventListener("click", async () => {
				const meal = mealFromTemplate(template);
				await this.onSave(meal);
				this.close();
			});
		}
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class AddPartModal extends Modal {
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

class EditMealModal extends Modal {
	private meal: Meal;
	private ingredients: Ingredient[];
	private onSave: (meal: Meal) => Promise<void>;
	private editedParts: MealPart[];

	constructor(app: any, meal: Meal, ingredients: Ingredient[], onSave: (meal: Meal) => Promise<void>) {
		super(app);
		this.meal = { ...meal, parts: meal.parts.map(p => ({ ...p })) };
		this.editedParts = this.meal.parts;
		this.ingredients = ingredients;
		this.onSave = onSave;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("edit-meal-modal");

		contentEl.createEl("h2", { text: "Edit Meal" });

		const form = contentEl.createEl("div", { cls: "meal-form" });

		const nameGroup = form.createEl("div", { cls: "input-group" });
		nameGroup.createEl("label", { text: "Meal name *" });
		const nameInput = nameGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		nameInput.value = this.meal.name;

		const partsSection = form.createEl("div", { cls: "parts-section" });
		partsSection.createEl("label", { text: "Ingredients" });
		
		const partsContainer = partsSection.createEl("div", { cls: "parts-list" });
		this.renderEditableParts(partsContainer);
		
		const addPartBtn = partsSection.createEl("button", { cls: "add-part-btn", text: "+ Add Ingredient" });
		addPartBtn.addEventListener("click", () => {
			const modal = new AddPartModal(this.app, this.ingredients, (part) => {
				this.editedParts.push(part);
				this.renderEditableParts(partsContainer);
			});
			modal.open();
		});

		const actions = contentEl.createEl("div", { cls: "modal-actions" });

		const saveBtn = actions.createEl("button", { cls: "mod-cta", text: "Save" });
		saveBtn.addEventListener("click", async () => {
			if (!nameInput.value.trim()) {
				new Notice("Meal name is required");
				return;
			}
			this.meal.name = nameInput.value.trim();
			this.meal.parts = this.editedParts;
			await this.onSave(this.meal);
			this.close();
		});

		const cancelBtn = actions.createEl("button", { text: "Cancel" });
		cancelBtn.addEventListener("click", () => this.close());
	}

	private renderEditableParts(container: HTMLElement) {
		container.empty();
		
		if (this.editedParts.length === 0) {
			container.createEl("div", { cls: "empty-parts", text: "No ingredients" });
			return;
		}

		for (let i = 0; i < this.editedParts.length; i++) {
			const part = this.editedParts[i];
			const partEl = container.createEl("div", { cls: "part-item editable" });
			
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
				this.renderEditableParts(container);
			});
		}
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class LogSlotModal extends Modal {
	private slot: MealSlot;
	private ingredients: Ingredient[];
	private inventory: InventoryItem[];
	private onSave: (slot: MealSlot, inventory: InventoryItem[]) => Promise<void>;

	constructor(
		app: any, 
		slot: MealSlot, 
		ingredients: Ingredient[], 
		inventory: InventoryItem[],
		onSave: (slot: MealSlot, inventory: InventoryItem[]) => Promise<void>
	) {
		super(app);
		this.slot = JSON.parse(JSON.stringify(slot));
		this.ingredients = ingredients;
		this.inventory = JSON.parse(JSON.stringify(inventory));
		this.onSave = onSave;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("log-slot-modal");

		contentEl.createEl("h2", { text: `Log: ${this.slot.name}` });

		const form = contentEl.createEl("div", { cls: "log-form" });

		const timeGroup = form.createEl("div", { cls: "input-group" });
		timeGroup.createEl("label", { text: "Time eaten" });
		const timeInput = timeGroup.createEl("input", { type: "time" }) as HTMLInputElement;
		const now = new Date();
		timeInput.value = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

		contentEl.createEl("h3", { text: "Review & Edit Quantities" });

		const mealsContainer = contentEl.createEl("div", { cls: "log-meals" });
		
		for (const meal of this.slot.meals) {
			if (!meal.show) continue;
			
			const mealEl = mealsContainer.createEl("div", { cls: "log-meal" });
			mealEl.createEl("div", { cls: "log-meal-name", text: meal.name });

			for (const part of meal.parts) {
				const partEl = mealEl.createEl("div", { cls: "log-part" });
				
				const qtyInput = partEl.createEl("input", { type: "number", cls: "log-qty" }) as HTMLInputElement;
				qtyInput.value = String(part.quantity);
				qtyInput.step = "0.1";
				qtyInput.addEventListener("change", () => {
					part.quantity = parseFloat(qtyInput.value) || 0;
				});

				partEl.createEl("span", { text: `${part.unit} ${part.ingredient}` });
			}
		}

		const actions = contentEl.createEl("div", { cls: "modal-actions" });

		const logBtn = actions.createEl("button", { cls: "mod-cta", text: "Log Meal" });
		logBtn.addEventListener("click", async () => {
			this.slot.status = "logged";
			this.slot.loggedAt = timeInput.value;

			for (const meal of this.slot.meals) {
				if (!meal.show) continue;
				for (const part of meal.parts) {
					this.subtractFromInventory(part);
				}
			}

			await this.onSave(this.slot, this.inventory);
			this.close();
		});

		const cancelBtn = actions.createEl("button", { text: "Cancel" });
		cancelBtn.addEventListener("click", () => this.close());
	}

	private subtractFromInventory(part: MealPart) {
		const item = this.inventory.find(i => 
			i.item.toLowerCase().includes(part.ingredient.toLowerCase()) ||
			part.ingredient.toLowerCase().includes(i.item.toLowerCase())
		);
		
		if (item && item.quantity !== null) {
			item.quantity = Math.max(0, item.quantity - part.quantity);
		}
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class EditSlotModal extends Modal {
	private slot: MealSlot;
	private ingredients: Ingredient[];
	private onSave: (slot: MealSlot) => Promise<void>;

	constructor(
		app: any, 
		slot: MealSlot, 
		ingredients: Ingredient[],
		onSave: (slot: MealSlot) => Promise<void>
	) {
		super(app);
		this.slot = JSON.parse(JSON.stringify(slot));
		this.ingredients = ingredients;
		this.onSave = onSave;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("edit-slot-modal");

		contentEl.createEl("h2", { text: `Edit: ${this.slot.name}` });

		const form = contentEl.createEl("div", { cls: "edit-slot-form" });

		const nameGroup = form.createEl("div", { cls: "input-group" });
		nameGroup.createEl("label", { text: "Slot name" });
		const nameInput = nameGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		nameInput.value = this.slot.name;

		const timeGroup = form.createEl("div", { cls: "input-group" });
		const isLogged = this.slot.status === "logged";
		timeGroup.createEl("label", { text: isLogged ? "Time eaten" : "Planned time" });
		const timeInput = timeGroup.createEl("input", { type: "time" }) as HTMLInputElement;
		const currentTime = isLogged ? this.slot.loggedAt : this.slot.plannedTime;
		if (currentTime) {
			const cleanTime = currentTime.replace(/[^0-9:]/g, "");
			timeInput.value = cleanTime;
		}

		contentEl.createEl("h3", { text: "Meals" });

		const mealsContainer = contentEl.createEl("div", { cls: "edit-meals" });
		
		for (const meal of this.slot.meals) {
			const mealEl = mealsContainer.createEl("div", { cls: "edit-meal" });
			
			const mealHeader = mealEl.createEl("div", { cls: "edit-meal-header" });
			mealHeader.createEl("span", { cls: "edit-meal-name", text: meal.name });
			
			if (!meal.show) {
				mealHeader.createEl("span", { cls: "edit-meal-hidden", text: "(hidden)" });
			}

			for (const part of meal.parts) {
				const partEl = mealEl.createEl("div", { cls: "edit-part" });
				
				const qtyInput = partEl.createEl("input", { type: "number", cls: "edit-qty" }) as HTMLInputElement;
				qtyInput.value = String(part.quantity);
				qtyInput.step = "0.1";
				qtyInput.addEventListener("change", () => {
					part.quantity = parseFloat(qtyInput.value) || 0;
				});

				partEl.createEl("span", { text: `${part.unit} ${part.ingredient}` });
			}
		}

		const actions = contentEl.createEl("div", { cls: "modal-actions" });

		const saveBtn = actions.createEl("button", { cls: "mod-cta", text: "Save Changes" });
		saveBtn.addEventListener("click", async () => {
			this.slot.name = nameInput.value.trim() || this.slot.name;
			
			if (isLogged) {
				this.slot.loggedAt = timeInput.value;
			} else {
				this.slot.plannedTime = timeInput.value;
			}

			await this.onSave(this.slot);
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
