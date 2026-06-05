import { Notice, Platform, setIcon } from "obsidian";
import type DietTrackerPlugin from "../../main";
import {
	type DayPlan, type MealSlot, type MealPart, type MealTemplatesData, type MealTemplate,
	type DayType, type SlotEntry,
	createEmptyDayPlan, createMealSlot, createMealPart, entryFromIngredient, entryFromTemplate, entryFromMealName,
	formatLocalTimeHHmm,
	parseDayPlan, formatDayPlan, parseMealTemplates, formatMealTemplates, createMealTemplate,
	entryHasRemaining
} from "@diet-tracker/core";
import { parseIngredientsCSV, formatIngredientsCSV, type Ingredient } from "@diet-tracker/core";
import { parseIngredientServingsCSV, formatIngredientServingsCSV, type IngredientServingRow } from "@diet-tracker/core";
import { migrateLegacyServings } from "@diet-tracker/core";
import { getDefaultUnitForIngredient, mountPartUnitControls } from "@diet-tracker/core";
import {
	getIngredientDisplayName,
	formatPartDisplayLine,
	resolveIngredientDisplayName,
	resolveLoggedSlotDisplayName,
	resolveSlotEntryDisplayName,
} from "@diet-tracker/core";
import { parseInventoryLotsCSV, formatInventoryLotsCSV, generateLotId, type InventoryLot } from "@diet-tracker/core";
import { addRemindDays } from "@diet-tracker/core";
import { checkPartAvailability, formatPartInventoryStockHint } from "@diet-tracker/core";
import { normalizePart } from "@diet-tracker/core";
import { applyDayPlanPreset, parseDayPlanPresets, type DayPlanPresetsData, createDefaultDayPlanPresets } from "@diet-tracker/core";
import { applyLogAllRemainingInSlot, applyLogEntry } from "@diet-tracker/core";
import { getEntryServings, parseServingsValue, setEntryServings } from "@diet-tracker/core";
import {
	calculatePartMacros, calculateEntryMacros, calculateSlotMacros, calculateDayTotals,
	addMacros, formatMacroValue, getDayAlcoholTotals, type Macros
} from "@diet-tracker/core";
import { type MacroTargets, type MacroTarget, NO_MACRO_TARGETS } from "../settings";
import {
	type TargetPhase, parseTargetsCSV, findActiveTargets, findActivePhase
} from "@diet-tracker/core";
import type { WeightEntry } from "@diet-tracker/core";
import { getLatestWeightKg, loadWeightEntries, upsertWeightEntry } from "../utils/weights";
import { renderKcalDayChart } from "../utils/kcal-day-chart";
import { renderDietWeightPanel } from "../ui/diet-weight-panel";
import { mountDeleteButton, mountIconButton, mountLogButton, mountOverflowMenu } from "../ui/diet-actions";
import { INGREDIENTS_VIEW_ICON } from "../diet-tracker-nav";
import {
	SaveAsTemplateModal, LogEntryModal, QuickLogModal, LeftoverModal,
	LogAllRemainingModal, EditLogMealTimeModal, setupInlineIngredientPicker, setupInlineMealPicker
} from "./meal-planner-modals";
import { TemplateBrowserModal } from "./TemplateBrowser";
import { LogWeightModal } from "./log-weight-modal";
import { IngredientFormModal } from "./IngredientsDatabase";
import {
	applyIngredientFormSave,
	type IngredientFormPayload,
} from "@diet-tracker/core";
import {
	compareLoggedTimesOnDietDay,
	formatLoggedTimeOnDietDay,
	formatRolloverTimeLabel,
	getDayRolloverMinutes,
	getEffectiveDietDate,
	shouldOfferPreviousDietDay,
	toLocalDateString,
} from "@diet-tracker/core";

export class MealPlanner {
	private container: HTMLElement;
	private plugin: DietTrackerPlugin;
	private widgetEl: HTMLElement | null = null;
	
	private currentDate: Date;
	private dayPlan: DayPlan | null = null;
	private ingredients: Ingredient[] = [];
	private ingredientServings: IngredientServingRow[] = [];
	private inventoryLots: InventoryLot[] = [];
	private templates: MealTemplatesData = { templates: [] };
	private dayPlanPresets: DayPlanPresetsData = createDefaultDayPlanPresets();
	private targetPhases: TargetPhase[] = [];
	private weightEntries: WeightEntry[] = [];

	private fileWatcherRef: any = null;
	private refreshTimeout: NodeJS.Timeout | null = null;
	private expandedLoggedSlotIds = new Set<string>();

	constructor(container: HTMLElement, plugin: DietTrackerPlugin) {
		this.container = container;
		this.plugin = plugin;
		this.currentDate = getEffectiveDietDate(new Date(), this.getDayRolloverMinutes());
	}

	private getDayRolloverMinutes(): number | null {
		return getDayRolloverMinutes(this.plugin.settings.dayRolloverTime);
	}

	private get mealsBasePath(): string {
		return this.plugin.settings.mealsBasePath;
	}

	private get mealTemplatesPath(): string {
		return this.plugin.settings.mealTemplatesPath;
	}

	private get ingredientServingsFilePath(): string {
		return this.plugin.settings.ingredientServingsFilePath;
	}

	private get ingredientsFilePath(): string {
		return this.plugin.settings.ingredientsFilePath;
	}

	private get inventoryLotsFilePath(): string {
		return this.plugin.settings.inventoryLotsFilePath;
	}

	private get weightsFilePath(): string {
		return this.plugin.settings.weightsFilePath;
	}

	private getDateString(date: Date): string {
		return toLocalDateString(date);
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

	/** Jump to a calendar diet day (from dashboard or deep link). */
	async setViewedDate(dateStr: string) {
		const [y, m, d] = dateStr.split("-").map(Number);
		if (!y || !m || !d) return;
		this.currentDate = new Date(y, m - 1, d);
		await this.loadAllData();
		if (this.widgetEl) this.renderContent();
	}

	private registerFileWatcher() {
		this.fileWatcherRef = this.plugin.app.vault.on("modify", (file) => {
			const relevantPaths = [
				this.getDayPlanPath(this.currentDate),
				this.ingredientsFilePath,
				this.ingredientServingsFilePath,
				this.inventoryLotsFilePath,
				this.plugin.settings.targetsFilePath,
				this.mealTemplatesPath,
				this.weightsFilePath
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
		await this.loadDayPlan();
		await this.loadIngredients();
		await this.loadIngredientServings();
		await Promise.all([
			this.loadInventoryLots(),
			this.loadTemplates(),
			this.loadDayPlanPresets(),
			this.loadTargetPhases(),
			this.loadWeights()
		]);
		await this.normalizeDayPlanUnits();
	}

	private async normalizeDayPlanUnits() {
		if (!this.dayPlan) return;
		let changed = false;

		for (const slot of this.dayPlan.slots) {
			for (const entry of slot.entries) {
				entry.parts = entry.parts.map(part => {
					const next = normalizePart(part, this.ingredientServings);
					if (
						next.unit !== part.unit ||
						next.quantity !== part.quantity ||
						next.plannedTotal !== part.plannedTotal
					) {
						changed = true;
					}
					return next;
				});
			}
		}

		if (changed) {
			await this.saveDayPlan();
		}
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

	private async writeVaultFile(path: string, content: string) {
		const file = this.plugin.app.vault.getAbstractFileByPath(path);
		if (file) {
			await this.plugin.app.vault.modify(file as any, content);
		} else {
			await this.ensureDirectoryExists(path);
			await this.plugin.app.vault.create(path, content);
		}
	}

	private async saveIngredientsToVault() {
		await this.writeVaultFile(
			this.ingredientsFilePath,
			formatIngredientsCSV(this.ingredients)
		);
	}

	private async saveIngredientServingsToVault() {
		await this.writeVaultFile(
			this.ingredientServingsFilePath,
			formatIngredientServingsCSV(this.ingredientServings)
		);
	}

	private openCreateIngredientModal(
		suggestedName: string,
		onCreated: (ing: Ingredient) => void | Promise<void>
	) {
		const modal = new IngredientFormModal(
			this.plugin.app,
			"add",
			undefined,
			undefined,
			async (payload: IngredientFormPayload) => {
				if (this.ingredients.some(i => i.ingredient === payload.ingredient.ingredient)) {
					new Notice(`Ingredient id "${payload.ingredient.ingredient}" already exists`);
					return;
				}
				const applied = applyIngredientFormSave(
					this.ingredients,
					this.ingredientServings,
					"add",
					payload
				);
				this.ingredients = applied.ingredients.sort((a, b) =>
					getIngredientDisplayName(a).localeCompare(getIngredientDisplayName(b))
				);
				this.ingredientServings = applied.servings;
				if (applied.shouldSaveServings) {
					await this.saveIngredientServingsToVault();
				}
				await this.saveIngredientsToVault();
				await onCreated(payload.ingredient);
				new Notice(`Added ${getIngredientDisplayName(payload.ingredient)}`);
			},
			suggestedName
		);
		modal.open();
	}

	private async loadIngredientServings() {
		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.ingredientServingsFilePath);
			let rows: IngredientServingRow[] = [];
			if (file) {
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

	private async saveIngredientServings() {
		const csvContent = formatIngredientServingsCSV(this.ingredientServings);
		const file = this.plugin.app.vault.getAbstractFileByPath(this.ingredientServingsFilePath);
		if (file) {
			await this.plugin.app.vault.modify(file as any, csvContent);
		} else {
			const parts = this.ingredientServingsFilePath.split("/");
			parts.pop();
			let path = "";
			for (const part of parts) {
				path = path ? `${path}/${part}` : part;
				const folder = this.plugin.app.vault.getAbstractFileByPath(path);
				if (!folder) await this.plugin.app.vault.createFolder(path);
			}
			await this.plugin.app.vault.create(this.ingredientServingsFilePath, csvContent);
		}
	}

	private async loadInventoryLots() {
		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.inventoryLotsFilePath);
			if (file) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.inventoryLots = parseInventoryLotsCSV(content);
			} else {
				this.inventoryLots = [];
			}
		} catch {
			this.inventoryLots = [];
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

	private async loadDayPlanPresets() {
		try {
			const path = this.plugin.settings.dayPlanPresetsFilePath;
			const file = this.plugin.app.vault.getAbstractFileByPath(path);
			if (file) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.dayPlanPresets = parseDayPlanPresets(content);
			} else {
				this.dayPlanPresets = createDefaultDayPlanPresets();
			}
		} catch {
			this.dayPlanPresets = createDefaultDayPlanPresets();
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

	private async loadWeights() {
		this.weightEntries = await loadWeightEntries(this.plugin.app, this.weightsFilePath);
	}

	private getTargetsForDate(date: string, dayType: DayType): MacroTargets {
		return findActiveTargets(this.targetPhases, date, dayType) ?? NO_MACRO_TARGETS;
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

	private async saveInventoryLots() {
		const content = formatInventoryLotsCSV(this.inventoryLots);
		const file = this.plugin.app.vault.getAbstractFileByPath(this.inventoryLotsFilePath);
		if (file) {
			await this.plugin.app.vault.modify(file as any, content);
		} else {
			await this.ensureDirectoryExists(this.inventoryLotsFilePath);
			await this.plugin.app.vault.create(this.inventoryLotsFilePath, content);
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

	private renderContent() {
		if (!this.widgetEl) return;
		this.widgetEl.empty();

		this.renderHeader();
		this.renderLogSection();
		this.renderTotalsSection();
		this.renderPlanSection();
		this.renderFooterActions();
	}

	private renderHeader() {
		if (!this.widgetEl) return;

		const header = this.widgetEl.createEl("div", { cls: "planner-header" });
		const dateStr = this.getDateString(this.currentDate);
		const currentDayType = this.dayPlan?.dayType || "rest";
		const currentPhase = this.getPhaseForDate(dateStr);

		const mainRow = header.createEl("div", { cls: "planner-header-main" });

		const left = mainRow.createEl("div", { cls: "planner-header-left" });

		const nav = left.createEl("div", { cls: "date-nav" });
		const prevBtn = nav.createEl("button", { cls: "nav-btn", text: "◀" });
		prevBtn.addEventListener("click", () => this.changeDate(-1));

		const dateDisplay = nav.createEl("h1", { cls: "date-display" });
		dateDisplay.textContent = this.currentDate.toLocaleDateString("en-GB", {
			weekday: "long",
			day: "numeric",
			month: "long",
			year: "numeric"
		});

		const nextBtn = nav.createEl("button", { cls: "nav-btn", text: "▶" });
		nextBtn.addEventListener("click", () => this.changeDate(1));

		const todayBtn = nav.createEl("button", {
			cls: "nav-btn nav-btn-today",
			text: "Diet day",
		});
		todayBtn.setAttribute("title", "Jump to current diet day (respects day-end setting)");
		todayBtn.addEventListener("click", () => void this.goToDietDay());

		const metaRow = left.createEl("div", { cls: "planner-meta-row" });
		this.renderDietDayRolloverHint(metaRow);
		if (currentPhase) {
			metaRow.createEl("span", { cls: "planner-phase-name", text: currentPhase });
		}

		const dayTypeSelect = metaRow.createEl("select", { cls: "planner-day-type-select" }) as HTMLSelectElement;
		dayTypeSelect.createEl("option", { value: "rest", text: "Rest day" });
		dayTypeSelect.createEl("option", { value: "training", text: "Training day" });
		dayTypeSelect.value = currentDayType;
		dayTypeSelect.addEventListener("change", () => {
			void this.setDayType(dayTypeSelect.value as DayType);
		});

		this.renderMacroSnapshot(left, dateStr, currentDayType);

		if (Platform.isMobile) {
			const right = mainRow.createEl("div", { cls: "planner-header-right" });
			this.renderWeightPanel(right, dateStr);
		}
	}

	private renderFooterActions() {
		if (!this.widgetEl) return;

		const footer = this.widgetEl.createEl("div", { cls: "planner-footer-actions" });
		const refreshBtn = footer.createEl("button", { cls: "action-btn", text: "↻ Reload" });
		refreshBtn.setAttribute("title", "Reload all data (ingredients, inventory, templates)");
		refreshBtn.addEventListener("click", () => this.refresh());
		const exportBtn = footer.createEl("button", { cls: "action-btn", text: "Export MD" });
		exportBtn.addEventListener("click", () => this.exportMarkdown());
	}

	private renderWeightPanel(container: HTMLElement, dateStr: string) {
		renderDietWeightPanel({
			container,
			dateStr,
			entries: this.weightEntries,
			mode: "compact",
			onLog: (d) => this.openLogWeightModal(d),
		});
	}

	private renderMacroSnapshot(container: HTMLElement, dateStr: string, dayType: DayType) {
		const plan = this.dayPlan || createEmptyDayPlan(dateStr, dayType);
		const targets = this.getTargetsForDate(dateStr, dayType);
		const { eaten, projected } = calculateDayTotals(plan, this.ingredients, this.ingredientServings);

		const snapshot = container.createEl("div", { cls: "planner-macro-snapshot" });

		this.renderMacroKcalColumn(snapshot, eaten.kcal, projected.kcal, targets.kcal);

		const compactColumns = [
			{ label: "P", value: eaten.protein, target: targets.protein, decimals: 0, unit: "g" },
			{ label: "F", value: eaten.fat, target: targets.fat, decimals: 0, unit: "g" },
			{ label: "C", value: eaten.carbs, target: targets.carbs, decimals: 0, unit: "g" },
			{ label: "Fb", value: eaten.fiber, target: targets.fiber, decimals: 0, unit: "g" }
		];

		for (const col of compactColumns) {
			this.renderMacroProgressColumn(snapshot, col, true);
		}
	}

	private renderMacroKcalColumn(
		snapshot: HTMLElement,
		eatenKcal: number,
		plannedKcal: number,
		target: MacroTarget
	) {
		const item = snapshot.createEl("div", { cls: "macro-progress-item macro-progress-item--kcal" });
		item.createEl("span", { cls: "macro-progress-label", text: "kcal" });
		item.createEl("span", {
			cls: "macro-progress-target",
			text: this.formatTarget(target, "")
		});

		const chartHost = item.createEl("div", { cls: "macro-progress-bar macro-progress-bar--kcal" });
		renderKcalDayChart(chartHost, eatenKcal, plannedKcal, target);

		const footer = item.createEl("div", { cls: "macro-progress-footer" });
		footer.createEl("span", {
			cls: "macro-progress-eaten",
			text: `${formatMacroValue(eatenKcal, 0)} eaten`
		});
		this.renderMacroProgressRemaining(footer, eatenKcal, target, "", 0);
	}

	private renderMacroProgressColumn(
		snapshot: HTMLElement,
		col: { label: string; value: number; target: MacroTarget; decimals: number; unit: string },
		isCompact: boolean
	) {
		const item = snapshot.createEl("div", {
			cls: `macro-progress-item${isCompact ? " macro-progress-item--compact" : ""}`
		});
		item.createEl("span", { cls: "macro-progress-label", text: col.label });
		item.createEl("span", {
			cls: "macro-progress-target",
			text: this.formatTarget(col.target, col.unit)
		});

		const { percent, status } = this.getMacroProgress(col.value, col.target);
		const bar = item.createEl("div", {
			cls: "macro-progress-bar",
			attr: { title: `${Math.round(percent)}% toward target` }
		});
		const fill = bar.createEl("div", { cls: `macro-progress-fill status-${status}` });
		fill.style.width = `${percent}%`;

		if (col.target.max !== null && col.target.min > 0 && col.target.min < col.target.max) {
			const minMark = bar.createEl("div", { cls: "macro-progress-min-mark" });
			minMark.style.left = `${(col.target.min / col.target.max) * 100}%`;
		}

		const footer = item.createEl("div", { cls: "macro-progress-footer" });
		footer.createEl("span", {
			cls: "macro-progress-eaten",
			text: `${formatMacroValue(col.value, col.decimals)}${col.unit}`
		});
		this.renderMacroProgressRemaining(footer, col.value, col.target, col.unit, col.decimals);
	}

	private getMacroProgress(current: number, target: MacroTarget): { percent: number; status: "under" | "in" | "over" } {
		if (target.max === null) {
			const percent = target.min > 0 ? Math.min(100, (current / target.min) * 100) : 0;
			return { percent, status: current >= target.min ? "in" : "under" };
		}

		const percent = target.max > 0 ? Math.min(100, (current / target.max) * 100) : 0;
		if (current < target.min) return { percent, status: "under" };
		if (current > target.max) return { percent, status: "over" };
		return { percent, status: "in" };
	}

	private renderMacroProgressRemaining(
		container: HTMLElement,
		current: number,
		target: MacroTarget,
		unit: string,
		decimals: number
	) {
		const cell = container.createEl("span", { cls: "macro-progress-remaining" });

		if (target.max === null) {
			if (current >= target.min) {
				cell.setText("✓");
				cell.addClass("status-good");
				return;
			}
			const remaining = target.min - current;
			cell.setText(`${formatMacroValue(remaining, decimals)}${unit} left`);
			cell.addClass("status-warning");
			return;
		}

		if (current < target.min) {
			const remaining = target.min - current;
			cell.setText(`${formatMacroValue(remaining, decimals)}${unit} left`);
			cell.addClass("status-warning");
		} else if (current > target.max) {
			const over = current - target.max;
			cell.setText(`+${formatMacroValue(over, decimals)}${unit}`);
			cell.addClass("status-over");
		} else {
			cell.setText("✓");
			cell.addClass("status-good");
		}
	}

	private openLogWeightModal(dateStr: string) {
		new LogWeightModal(this.plugin.app, {
			date: dateStr,
			defaultWeightKg: getLatestWeightKg(this.weightEntries),
			onSave: async (entry) => {
				await this.saveWeightEntry(entry);
			}
		}).open();
	}

	private async saveWeightEntry(entry: WeightEntry) {
		this.weightEntries = await upsertWeightEntry(this.plugin.app, this.weightsFilePath, entry);
		new Notice(`Logged weight: ${entry.weight_kg.toFixed(2)} kg`);
		this.renderContent();
		void this.plugin.refreshWeightSidebar();
	}

	async refreshWeights() {
		await this.loadWeights();
		this.renderContent();
	}

	private renderPlanSection() {
		if (!this.widgetEl) return;

		const section = this.widgetEl.createEl("div", { cls: "planner-section plan-section" });

		const sectionHeader = section.createEl("div", { cls: "section-header-row" });
		sectionHeader.createEl("h2", { text: "Plan" });

		const presetSelect = sectionHeader.createEl("select", { cls: "plan-preset-select" }) as HTMLSelectElement;
		presetSelect.createEl("option", { value: "", text: "Insert plan…" });
		for (const preset of this.dayPlanPresets.presets) {
			presetSelect.createEl("option", { value: preset.id, text: preset.name });
		}

		const insertPlanBtn = sectionHeader.createEl("button", { cls: "action-btn", text: "Insert" });
		insertPlanBtn.addEventListener("click", () => {
			const presetId = presetSelect.value;
			if (!presetId) {
				new Notice("Select a plan preset first");
				return;
			}
			void this.insertDayPlanPreset(presetId);
		});

		this.renderInlineMealTimeAdd(section, "top");

		const plannedSlots = (this.dayPlan?.slots.filter(s => s.status === "planned") || [])
			.sort((a, b) => this.compareSlotTimes(a.plannedTime, b.plannedTime));

		if (plannedSlots.length === 0) {
			section.createEl("div", { cls: "empty-message", text: "Nothing planned yet. Add a meal time below." });
		} else {
			for (const slot of plannedSlots) {
				this.renderPlannedSlot(section, slot);
			}

			this.renderTotalsGrid(section, false);
		}

		this.renderInlineMealTimeAdd(section, "bottom");
	}

	private renderInlineMealTimeAdd(section: HTMLElement, position: "top" | "bottom") {
		const ghost = section.createEl("button", {
			cls: `meal-time-ghost meal-time-ghost-${position}`,
			text: "+ Meal time",
		});
		ghost.addEventListener("click", () => {
			const n = (this.dayPlan?.slots.filter(s => s.status === "planned").length ?? 0) + 1;
			void this.addInlineMealTime(`Meal Time ${n}`);
		});
	}

	private async addInlineMealTime(name: string) {
		if (!this.dayPlan) {
			this.dayPlan = createEmptyDayPlan(this.getDateString(this.currentDate));
		}
		const newSlot = createMealSlot(name, formatLocalTimeHHmm());
		this.dayPlan.slots.push(newSlot);
		await this.saveDayPlan();
		this.renderContent();
	}

	private async insertDayPlanPreset(presetId: string) {
		const preset = this.dayPlanPresets.presets.find(p => p.id === presetId);
		if (!preset) {
			new Notice("Plan preset not found");
			return;
		}
		const dateStr = this.getDateString(this.currentDate);
		if (!this.dayPlan) {
			this.dayPlan = createEmptyDayPlan(dateStr, preset.dayType);
		}

		const result = applyDayPlanPreset(this.dayPlan, preset, this.templates.templates);
		this.dayPlan = result.plan;
		await this.saveDayPlan();
		this.renderContent();

		if (result.addedSlotNames.length > 0) {
			new Notice(`Inserted plan: ${result.addedSlotNames.join(", ")}`);
		}
		if (result.errors.length > 0) {
			new Notice(result.errors.join(" · "), 8000);
		}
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
		new Notice(`Reloaded: ${this.ingredients.length} ingredients, ${this.inventoryLots.length} inventory lots`);
	}

	private async changeDate(delta: number) {
		this.currentDate = new Date(this.currentDate);
		this.currentDate.setDate(this.currentDate.getDate() + delta);
		await this.loadDayPlan();
		this.renderContent();
	}

	private async goToDietDay() {
		this.currentDate = getEffectiveDietDate(new Date(), this.getDayRolloverMinutes());
		await this.loadDayPlan();
		this.renderContent();
	}

	private renderDietDayRolloverHint(metaRow: HTMLElement) {
		const rolloverMinutes = this.getDayRolloverMinutes();
		if (rolloverMinutes === null) return;

		const now = new Date();
		const rolloverLabel = formatRolloverTimeLabel(
			this.plugin.settings.dayRolloverTime ?? "04:00"
		);
		const effective = getEffectiveDietDate(now, rolloverMinutes);

		if (shouldOfferPreviousDietDay(this.currentDate, now, rolloverMinutes)) {
			const hint = metaRow.createEl("div", { cls: "diet-day-rollover-hint" });
			hint.createEl("span", {
				text: `After midnight — before ${rolloverLabel} this snack belongs on the previous diet day.`,
			});
			const effectiveLabel = effective.toLocaleDateString("en-GB", {
				weekday: "short",
				day: "numeric",
				month: "short",
			});
			const btn = hint.createEl("button", {
				cls: "diet-day-rollover-btn",
				text: `Open diet day (${effectiveLabel})`,
			});
			btn.addEventListener("click", () => void this.goToDietDay());
			return;
		}

		if (this.getDateString(this.currentDate) === this.getDateString(effective)) {
			const calendarToday = toLocalDateString(now);
			if (this.getDateString(this.currentDate) !== calendarToday) {
				metaRow.createEl("span", {
					cls: "diet-day-rollover-hint diet-day-rollover-hint--active",
					text: `Diet day until ${rolloverLabel} (calendar: ${new Date(now.getFullYear(), now.getMonth(), now.getDate()).toLocaleDateString("en-GB", { day: "numeric", month: "short" })})`,
				});
			}
		}
	}

	private renderLogSection() {
		if (!this.widgetEl) return;

		const section = this.widgetEl.createEl("div", { cls: "planner-section log-section" });
		const sectionHeader = section.createEl("div", { cls: "section-header-row" });
		sectionHeader.createEl("h2", { text: "Log" });

		const quickBtn = sectionHeader.createEl("button", { cls: "action-btn quick-log-btn", text: "+ Quick log" });
		quickBtn.setAttribute("title", "Log a meal or ingredient now without a meal time");
		quickBtn.addEventListener("click", () => this.openQuickLog());

		const rollover = this.getDayRolloverMinutes();
		const loggedSlots = (this.dayPlan?.slots.filter(s => s.status === "logged") || [])
			.sort((a, b) => compareLoggedTimesOnDietDay(a.loggedAt, b.loggedAt, rollover));

		if (loggedSlots.length === 0) {
			section.createEl("div", { cls: "empty-message", text: "No meals logged yet today" });
			return;
		}

		const slotsContainer = section.createEl("div", { cls: "log-slots" });
		for (const slot of loggedSlots) {
			this.renderLoggedSlot(slotsContainer, slot);
		}
	}

	private openQuickLog() {
		const dateStr = this.getDateString(this.currentDate);
		if (!this.dayPlan) {
			this.dayPlan = createEmptyDayPlan(dateStr);
		}
		const modal = new QuickLogModal(
			this.plugin.app,
			this.ingredients,
			this.templates.templates,
			this.ingredientServings,
			this.inventoryLots,
			this.dayPlan,
			async (plan, lots, _warnings, updateInventory) => {
				this.dayPlan = plan;
				await this.saveDayPlan();
				if (updateInventory) {
					this.inventoryLots = lots;
					await this.saveInventoryLots();
				}
				this.renderContent();
			},
			this.getDayRolloverMinutes()
		);
		modal.open();
	}

	private openLeftoverModal(entry: SlotEntry) {
		const modal = new LeftoverModal(
			this.plugin.app,
			resolveSlotEntryDisplayName(entry, this.ingredients),
			Boolean(entry.templateId),
			async (name, servings) => {
				await this.markEntryAsLeftover(entry, name, servings);
			}
		);
		modal.open();
	}

	private async markEntryAsLeftover(entry: SlotEntry, name: string, servings: number) {
		if (!entry.templateId) {
			const template = createMealTemplate(name, entry.parts.map(p => ({ ...p })));
			this.templates.templates.push(template);
			entry.templateId = template.id;
			if (name) entry.name = name;
			await this.saveTemplates();
			await this.saveDayPlan();
		}

		const lot: InventoryLot = {
			id: generateLotId(),
			ingredient_id: "",
			label: `Leftover: ${name}`,
			state: "leftover",
			quantity: servings,
			unit: "serving",
			expiry_date: "",
			opened_date: "",
			days_after_open: null,
			pack_size: null,
			skip_use_first: false,
			notes: `Leftover from ${this.getDateString(this.currentDate)}`,
			remind_on: addRemindDays(new Date(), 2),
		};
		this.inventoryLots.push(lot);
		await this.saveInventoryLots();

		new Notice(`Saved leftover "${name}" — reminder in 2 days`);
	}

	private renderLoggedSlot(container: HTMLElement, slot: MealSlot) {
		const slotEl = container.createEl("div", { cls: "slot-card logged" });
		const expanded = this.expandedLoggedSlotIds.has(slot.id);
		const slotMacros = calculateSlotMacros(slot, this.ingredients, true, this.ingredientServings);

		const slotHeader = slotEl.createEl("div", { cls: "slot-header logged-slot-header" });
		const headerMain = slotHeader.createEl("div", { cls: "logged-slot-header-main" });

		const expandBtn = headerMain.createEl("button", {
			cls: "diet-btn-icon logged-slot-expand",
			attr: {
				type: "button",
				"aria-label": expanded ? "Collapse meal time details" : "Expand meal time details",
				"aria-expanded": String(expanded),
				title: expanded ? "Collapse meal time details" : "Meal time details",
			},
		});
		const expandIcon = expandBtn.createSpan({ cls: "diet-btn-icon-svg" });
		setIcon(expandIcon, expanded ? "chevron-down" : "chevron-right");
		expandBtn.addEventListener("click", () => {
			if (this.expandedLoggedSlotIds.has(slot.id)) {
				this.expandedLoggedSlotIds.delete(slot.id);
			} else {
				this.expandedLoggedSlotIds.add(slot.id);
			}
			this.renderContent();
		});

		const titleRow = headerMain.createEl("div", { cls: "logged-slot-title-row" });
		titleRow.createEl("span", {
			cls: "slot-name",
			text: this.formatLoggedSlotTitle(slot),
		});
		mountIconButton(titleRow, {
			label: "Edit logged meal time",
			icon: "pencil",
			cls: "diet-btn-icon-ghost",
			onClick: () => this.openEditLogMealTimeModal(slot),
		});

		this.renderMacroSummaryRow(headerMain, slotMacros);

		const detailsEl = slotEl.createEl("div", {
			cls: `logged-slot-details${expanded ? "" : " hidden"}`,
		});
		for (const entry of slot.entries) {
			if (!entry.show) continue;
			this.renderLoggedEntry(detailsEl, entry);
		}
	}

	private renderLoggedEntry(container: HTMLElement, entry: SlotEntry) {
		const entryEl = container.createEl("div", { cls: `entry-item entry-${entry.type}` });
		const nameRow = entryEl.createEl("div", { cls: "logged-entry-name-row" });
		nameRow.createEl("span", { cls: "entry-name", text: resolveSlotEntryDisplayName(entry, this.ingredients) });
		if (entry.type === "meal" && entry.parts.length > 0) {
			mountIconButton(nameRow, {
				label: "Mark as leftover",
				icon: "box",
				cls: "diet-btn-icon-ghost",
				title: "Mark as leftover — save the meal and remind in 2 days",
				onClick: () => this.openLeftoverModal(entry),
			});
		}

		const table = entryEl.createEl("table", { cls: "macros-table" });
		const thead = table.createEl("thead");
		const headerRow = thead.createEl("tr");
		headerRow.createEl("th", { text: "Ingredient", cls: "col-ingredient" });
		headerRow.createEl("th", { text: "kcal", cls: "col-macro" });
		headerRow.createEl("th", { text: "P", cls: "col-macro", attr: { title: "Protein (g)" } });
		headerRow.createEl("th", { text: "F", cls: "col-macro", attr: { title: "Fat (g)" } });
		headerRow.createEl("th", { text: "C", cls: "col-macro", attr: { title: "Carbs (g)" } });
		headerRow.createEl("th", { text: "Fb", cls: "col-macro", attr: { title: "Fiber (g)" } });

		const tbody = table.createEl("tbody");
		for (const part of entry.parts) {
			this.renderPartRow(tbody, part, false);
		}
	}

	private formatLoggedSlotTitle(slot: MealSlot): string {
		const time = formatLoggedTimeOnDietDay(slot.loggedAt, this.getDayRolloverMinutes());
		return `${time} – ${resolveLoggedSlotDisplayName(slot, this.ingredients)}`;
	}

	private renderMacroSummaryRow(parent: HTMLElement, macros: Macros) {
		const row = parent.createEl("div", { cls: "logged-slot-macros macro-summary-row" });
		const columns = [
			{ label: "kcal", value: formatMacroValue(macros.kcal, 0), unit: "" },
			{ label: "P", value: formatMacroValue(macros.protein), unit: "g" },
			{ label: "F", value: formatMacroValue(macros.fat), unit: "g" },
			{ label: "C", value: formatMacroValue(macros.carbs), unit: "g" },
			{ label: "Fb", value: formatMacroValue(macros.fiber), unit: "g" },
		];

		for (const col of columns) {
			const item = row.createEl("div", { cls: "macro-summary-item" });
			item.createEl("span", { cls: "macro-summary-label", text: col.label });
			item.createEl("span", { cls: "macro-summary-value", text: `${col.value}${col.unit}` });
		}
	}

	private renderAlcoholSummary(container: HTMLElement, eaten: Macros, planned: Macros) {
		const alcoholTotals = getDayAlcoholTotals(eaten, planned);
		if (!alcoholTotals) return;

		const alcoholLine = container.createEl("div", { cls: "totals-alcohol-summary" });
		setIcon(alcoholLine.createSpan({ cls: "totals-alcohol-icon" }), "wine");
		alcoholLine.createEl("strong", {
			cls: "totals-alcohol-consumed",
			text: `${formatMacroValue(alcoholTotals.consumed)}g`,
		});

		const hasExtraPlanned = alcoholTotals.projected > alcoholTotals.consumed + 0.01;
		if (hasExtraPlanned) {
			alcoholLine.createEl("span", {
				cls: "totals-alcohol-projected",
				text: ` (${formatMacroValue(alcoholTotals.projected)}g)`,
			});
		}
	}

	private renderPartRow(tbody: HTMLElement, part: MealPart, showInventoryWarning: boolean = true) {
		const row = tbody.createEl("tr", { cls: "part-row" });

		row.createEl("td", { 
			cls: "col-ingredient", 
			text: formatPartDisplayLine(part, this.ingredients, this.ingredientServings)
		});

		const macros = calculatePartMacros(part, this.ingredients, this.ingredientServings);
		if (macros) {
			row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.kcal, 0) });
			row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.protein) });
			row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.fat) });
			row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.carbs) });
			row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.fiber) });
		} else {
			for (let i = 0; i < 5; i++) row.createEl("td", { cls: "col-macro unknown", text: "?" });
		}

		if (showInventoryWarning) {
			const statusCell = row.createEl("td", { cls: "col-status" });
			const ingredient = this.ingredients.find(i => i.ingredient === part.ingredient);
			const availability = checkPartAvailability(part, ingredient, this.inventoryLots, this.ingredientServings);

			if (availability.urgency && ["expired", "critical", "soon"].includes(availability.urgency.tier)) {
				const badge = statusCell.createEl("span", {
					cls: `inventory-urgency urgency-${availability.urgency.tier}`,
					text: availability.urgency.tier === "expired" ? "⚠" : "⏳"
				});
				const lotNames = availability.matchingLots.slice(0, 3).map(l => l.label).join(", ");
				badge.setAttribute("title", `Use first: ${lotNames}`);
			}
		}
	}

	private appendMacroCells(parent: HTMLElement, macros: Macros, kcalDecimals: number = 0) {
		parent.createEl("span", { text: formatMacroValue(macros.kcal, kcalDecimals) });
		parent.createEl("span", { text: formatMacroValue(macros.protein) + "g" });
		parent.createEl("span", { text: formatMacroValue(macros.fat) + "g" });
		parent.createEl("span", { text: formatMacroValue(macros.carbs) + "g" });
		parent.createEl("span", { text: formatMacroValue(macros.fiber) + "g" });
	}

	private renderPartMacroTableHeader(thead: HTMLElement, includeActions = true) {
		const headerRow = thead.createEl("tr");
		headerRow.createEl("th", { text: "Ingredient", cls: "col-ingredient" });
		headerRow.createEl("th", { text: "kcal", cls: "col-macro" });
		headerRow.createEl("th", { text: "P", cls: "col-macro", attr: { title: "Protein (g)" } });
		headerRow.createEl("th", { text: "F", cls: "col-macro", attr: { title: "Fat (g)" } });
		headerRow.createEl("th", { text: "C", cls: "col-macro", attr: { title: "Carbs (g)" } });
		headerRow.createEl("th", { text: "Fb", cls: "col-macro", attr: { title: "Fiber (g)" } });
		if (includeActions) {
			headerRow.createEl("th", { text: "", cls: "col-actions" });
		}
	}

	private appendPartMacroCells(row: HTMLTableRowElement, macros: Macros | null) {
		if (macros) {
			row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.kcal, 0) });
			row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.protein) });
			row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.fat) });
			row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.carbs) });
			row.createEl("td", { cls: "col-macro", text: formatMacroValue(macros.fiber) });
		} else {
			for (let i = 0; i < 5; i++) {
				row.createEl("td", { cls: "col-macro unknown", text: "?" });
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
		const { eaten, projected: planned } = calculateDayTotals(plan, this.ingredients, this.ingredientServings);
		const committed = addMacros(eaten, planned);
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
			this.appendMacroCells(eatenRow, eaten);
		}

		const plannedRow = totalsGrid.createEl("div", { cls: "totals-row planned" });
		plannedRow.createEl("span", { text: "Planned" });
		this.appendMacroCells(plannedRow, planned);

		const targetRow = totalsGrid.createEl("div", { cls: "totals-row target" });
		targetRow.createEl("span", { text: "Target" });
		targetRow.createEl("span", { text: this.formatTarget(targets.kcal, "") });
		targetRow.createEl("span", { text: this.formatTarget(targets.protein, "g") });
		targetRow.createEl("span", { text: this.formatTarget(targets.fat, "g") });
		targetRow.createEl("span", { text: this.formatTarget(targets.carbs, "g") });
		targetRow.createEl("span", { text: this.formatTarget(targets.fiber, "g") });

		const projectedRow = totalsGrid.createEl("div", { cls: "totals-row projected" });
		projectedRow.createEl("span", { text: "Projected", attr: { title: "Eaten + planned" } });
		this.appendMacroCells(projectedRow, committed);

		const remainingRow = totalsGrid.createEl("div", { cls: "totals-row remaining" });
		remainingRow.createEl("span", { text: "Remaining" });
		this.renderRemainingCell(remainingRow, committed.kcal, targets.kcal, "");
		this.renderRemainingCell(remainingRow, committed.protein, targets.protein, "g");
		this.renderRemainingCell(remainingRow, committed.fat, targets.fat, "g");
		this.renderRemainingCell(remainingRow, committed.carbs, targets.carbs, "g");
		this.renderRemainingCell(remainingRow, committed.fiber, targets.fiber, "g");

		this.renderAlcoholSummary(container, eaten, planned);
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

	private pendingMealPickerEntryId: string | null = null;

	private renderPlannedSlot(container: HTMLElement, slot: MealSlot) {
		const slotEl = container.createEl("div", { cls: "slot-card planned" });

		const slotHeader = slotEl.createEl("div", { cls: "slot-header" });
		const nameInput = slotHeader.createEl("input", { type: "text", cls: "slot-name-input" }) as HTMLInputElement;
		nameInput.value = slot.name;
		nameInput.addEventListener("change", async () => {
			slot.name = nameInput.value.trim() || slot.name;
			await this.saveDayPlan();
		});

		const timeInput = slotHeader.createEl("input", { type: "time", cls: "slot-time-input" }) as HTMLInputElement;
		if (slot.plannedTime) timeInput.value = slot.plannedTime.replace(/^~/, "");
		timeInput.addEventListener("change", async () => {
			slot.plannedTime = timeInput.value;
			await this.saveDayPlan();
		});

		const slotActions = slotHeader.createEl("div", { cls: "slot-actions" });

		const entriesContainer = slotEl.createEl("div", { cls: "slot-entries" });
		for (const entry of slot.entries) {
			this.renderPlannedEntry(entriesContainer, slot, entry);
		}

		const mealPicker = slotEl.createEl("div", { cls: "inline-meal-picker hidden" });
		setupInlineMealPicker(mealPicker, {
			templates: this.templates.templates,
			onSelectTemplate: async (template, servings) => {
				await this.addTemplateMealToSlot(slot, template, servings);
			},
			onCreateMeal: async (name) => {
				await this.addEmptyMealToSlot(slot, name);
			},
			onOpenBrowser: () => {
				this.openTemplateBrowser(async (template, servings) => {
					await this.addTemplateMealToSlot(slot, template, servings);
				});
			},
		});

		const ingPicker = slotEl.createEl("div", { cls: "inline-ingredient-picker hidden" });
		setupInlineIngredientPicker(ingPicker, {
			ingredients: this.ingredients,
			onSelect: async (ing) => {
				slot.entries.push(entryFromIngredient(
					ing.ingredient,
					1,
					getDefaultUnitForIngredient(ing, this.ingredientServings),
					getIngredientDisplayName(ing)
				));
				await this.saveDayPlan();
				this.renderContent();
				new Notice(`Added ${getIngredientDisplayName(ing)}`);
			},
			onCreate: (query) => this.openCreateIngredientModal(query, async (ing) => {
				slot.entries.push(entryFromIngredient(
					ing.ingredient,
					1,
					getDefaultUnitForIngredient(ing, this.ingredientServings),
					getIngredientDisplayName(ing)
				));
				await this.saveDayPlan();
				this.renderContent();
			}),
		});
		mountIconButton(slotActions, {
			label: "Add meal",
			icon: "cooking-pot",
			title: "Search templates or create a grouped meal",
			onClick: () => {
				ingPicker.addClass("hidden");
				mealPicker.classList.toggle("hidden");
				if (!mealPicker.classList.contains("hidden")) {
					mealPicker.querySelector<HTMLInputElement>("input[type='text']")?.focus();
				}
			},
		});

		mountIconButton(slotActions, {
			label: "Add item",
			icon: INGREDIENTS_VIEW_ICON,
			cls: "diet-btn-icon-add-ingredient",
			title: "Single loose item (banana, cola)",
			onClick: () => {
				mealPicker.addClass("hidden");
				ingPicker.classList.toggle("hidden");
				if (!ingPicker.classList.contains("hidden")) {
					ingPicker.querySelector("input")?.focus();
				}
			},
		});

		mountLogButton(slotActions, {
			label: "Log all",
			title: "Log all items in this meal time",
			onClick: () => this.openLogAllModal(slot),
		});

		mountOverflowMenu(slotActions, {
			label: `Actions for ${slot.name}`,
			items: [
				{
					label: "Delete meal time",
					icon: "trash-2",
					danger: true,
					confirmMessage: `Delete meal time "${slot.name}"?`,
					onClick: () => this.deleteMealTime(slot, true),
				},
			],
		});

		const shownIngredientCount = slot.entries
			.filter(e => e.show)
			.reduce((n, e) => n + e.parts.filter(p => p.quantity > 0).length, 0);

		if (shownIngredientCount > 1) {
			const slotFooter = slotEl.createEl("div", { cls: "slot-footer" });
			const slotMacros = calculateSlotMacros(slot, this.ingredients, true, this.ingredientServings);
			const subtotalWrap = slotFooter.createEl("div", { cls: "slot-subtotal-wrap" });
			this.renderMacroRow(subtotalWrap, "Meal time subtotal", slotMacros, "slot-subtotal");
		}
	}

	private renderPlannedEntry(container: HTMLElement, slot: MealSlot, entry: SlotEntry) {
		if (!entryHasRemaining(entry) && entry.type === "ingredient") return;

		if (entry.type === "ingredient") {
			this.renderPlannedIngredientEntry(container, slot, entry);
		} else {
			this.renderPlannedMealEntry(container, slot, entry);
		}
	}

	private renderPlannedIngredientEntry(container: HTMLElement, slot: MealSlot, entry: SlotEntry) {
		const part = entry.parts[0];
		if (!part) return;

		const entryEl = container.createEl("div", {
			cls: `entry-item planned-entry entry-ingredient ${entry.show ? "" : "hidden-entry"}`,
		});

		const table = entryEl.createEl("table", { cls: "macros-table entry-single-ingredient-table" });
		const thead = table.createEl("thead");
		this.renderPartMacroTableHeader(thead);

		const tbody = table.createEl("tbody");
		const row = tbody.createEl("tr", { cls: "part-row editable-part entry-single-ingredient-row" });

		const nameCell = row.createEl("td", { cls: "col-ingredient" });
		const controls = nameCell.createEl("div", { cls: "entry-single-ingredient-controls" });

		const checkbox = controls.createEl("input", { type: "checkbox" }) as HTMLInputElement;
		checkbox.checked = entry.show;
		checkbox.addEventListener("change", () => this.toggleEntryShow(entry, checkbox.checked));

		const qtyUnitWrap = controls.createEl("span", { cls: "part-qty-unit-wrap" });
		const ingredient = this.ingredients.find(i => i.ingredient === part.ingredient);
		mountPartUnitControls(qtyUnitWrap, {
			part,
			ingredient,
			servingRows: this.ingredientServings,
			onChange: async () => {
				await this.saveDayPlan();
				this.renderContent();
			},
		});

		const displayName = ingredient
			? getIngredientDisplayName(ingredient)
			: part.ingredient.replace(/_/g, " ");
		controls.createEl("span", { cls: "part-ingredient-name", text: displayName });

		const macros = calculatePartMacros(part, this.ingredients, this.ingredientServings);
		this.appendPartMacroCells(row, macros);

		const actionsCell = row.createEl("td", { cls: "col-actions" });
		const entryActions = actionsCell.createEl("div", { cls: "entry-actions" });
		mountLogButton(entryActions, {
			label: "Log entry",
			onClick: () => this.openLogEntryModal(slot, entry),
		});
		mountDeleteButton(entryActions, {
			label: "Delete entry",
			confirmMessage: `Delete "${entry.name}"?`,
			onDelete: () => this.deleteEntry(slot, entry, true),
		});
	}

	private renderPlannedMealEntry(container: HTMLElement, slot: MealSlot, entry: SlotEntry) {
		const entryEl = container.createEl("div", { cls: `entry-item planned-entry entry-meal ${entry.show ? "" : "hidden-entry"}` });
		const entryHeader = entryEl.createEl("div", { cls: "entry-header entry-meal-header" });

		const checkbox = entryHeader.createEl("input", { type: "checkbox" }) as HTMLInputElement;
		checkbox.checked = entry.show;
		checkbox.addEventListener("change", () => this.toggleEntryShow(entry, checkbox.checked));

		const nameInput = entryHeader.createEl("input", { type: "text", cls: "entry-name-input" }) as HTMLInputElement;
		nameInput.value = entry.name;
		nameInput.addEventListener("change", async () => {
			entry.name = nameInput.value.trim() || entry.name;
			await this.saveDayPlan();
		});

		const servingsWrap = entryHeader.createEl("div", { cls: "entry-servings-wrap entry-servings-badge-wrap" });
		servingsWrap.createEl("span", { cls: "entry-servings-label", text: "×" });
		const servingsInput = servingsWrap.createEl("input", {
			type: "number",
			cls: "entry-servings-input entry-servings-badge",
			attr: { min: "0.01", step: "1", title: "Meal count (macros only)", "aria-label": "Meal count" }
		}) as HTMLInputElement;
		servingsInput.value = String(getEntryServings(entry));
		const applyServings = async () => {
			const next = parseServingsValue(servingsInput.value);
			if (next === null) {
				servingsInput.value = String(getEntryServings(entry));
				new Notice("Count must be a positive number");
				return;
			}
			setEntryServings(entry, next);
			await this.saveDayPlan();
			this.renderContent();
		};
		servingsInput.addEventListener("change", () => void applyServings());
		servingsInput.addEventListener("keydown", (e) => {
			if (e.key === "Enter") {
				e.preventDefault();
				void applyServings();
			}
		});

		const entryActions = entryHeader.createEl("div", { cls: "entry-actions" });

		const ingPicker = entryEl.createEl("div", {
			cls: `inline-ingredient-picker hidden entry-ingredient-picker${this.pendingMealPickerEntryId === entry.id ? " pending-open" : ""}`
		});
		setupInlineIngredientPicker(ingPicker, {
			ingredients: this.ingredients,
			onSelect: async (ing) => {
				entry.parts.push(createMealPart(
					ing.ingredient,
					1,
					getDefaultUnitForIngredient(ing, this.ingredientServings)
				));
				await this.saveDayPlan();
				this.pendingMealPickerEntryId = entry.id;
				this.renderContent();
			},
			onCreate: (query) => this.openCreateIngredientModal(query, async (ing) => {
				entry.parts.push(createMealPart(
					ing.ingredient,
					1,
					getDefaultUnitForIngredient(ing, this.ingredientServings)
				));
				await this.saveDayPlan();
				this.pendingMealPickerEntryId = entry.id;
				this.renderContent();
			}),
		});

		mountIconButton(entryActions, {
			label: "Add ingredient",
			icon: INGREDIENTS_VIEW_ICON,
			cls: "diet-btn-icon-add-ingredient",
			onClick: () => {
				ingPicker.classList.toggle("hidden");
				if (!ingPicker.classList.contains("hidden")) {
					ingPicker.querySelector("input")?.focus();
				}
			},
		});

		const hasRemaining = entry.parts.some(p => p.quantity > 0);
		mountLogButton(entryActions, {
			label: "Log entry",
			disabled: !hasRemaining,
			disabledTitle: "All ingredients already logged",
			onClick: () => this.openLogEntryModal(slot, entry),
		});

		mountOverflowMenu(entryActions, {
			label: `Actions for ${entry.name}`,
			items: [
				{
					label: "Save as template",
					icon: "layout-template",
					onClick: () => this.openSaveAsTemplate(entry),
				},
				{
					label: "Delete",
					icon: "trash-2",
					danger: true,
					confirmMessage: `Delete "${entry.name}"?`,
					onClick: () => this.deleteEntry(slot, entry, true),
				},
			],
		});

		if (this.pendingMealPickerEntryId === entry.id) {
			ingPicker.classList.remove("hidden");
			this.pendingMealPickerEntryId = null;
			requestAnimationFrame(() => ingPicker.querySelector("input")?.focus());
		}

		if (entry.parts.length === 0) {
			entryEl.createEl("p", { cls: "entry-empty-hint", text: "No ingredients yet — use the add ingredient button above" });
		} else {
			const table = entryEl.createEl("table", { cls: "macros-table" });
			const thead = table.createEl("thead");
			this.renderPartMacroTableHeader(thead);

			const tbody = table.createEl("tbody");
			entry.parts.forEach((part, idx) => {
				if (part.quantity <= 0) return;
				this.renderEditablePlannedPartRow(tbody, slot, entry, part, idx);
			});

			const entryMacros = calculateEntryMacros(entry, this.ingredients, this.ingredientServings);
			this.renderMacroTableRow(tbody, "Subtotal", entryMacros, "entry-subtotal-row", true);
		}
	}

	private renderEditablePlannedPartRow(
		tbody: HTMLElement,
		slot: MealSlot,
		entry: SlotEntry,
		part: MealPart,
		partIndex: number
	) {
		const row = tbody.createEl("tr", { cls: "part-row editable-part" });
		const nameCell = row.createEl("td", { cls: "col-ingredient" });
		const ingredient = this.ingredients.find(i => i.ingredient === part.ingredient);
		const qtyUnitWrap = nameCell.createEl("span", { cls: "part-qty-unit-wrap" });
		mountPartUnitControls(qtyUnitWrap, {
			part,
			ingredient,
			servingRows: this.ingredientServings,
			onChange: async () => {
				await this.saveDayPlan();
				this.renderContent();
			},
		});

		const displayName = ingredient
			? getIngredientDisplayName(ingredient)
			: part.ingredient.replace(/_/g, " ");
		nameCell.createEl("span", { cls: "part-ingredient-name", text: displayName });

		const stockHint = formatPartInventoryStockHint(
			part,
			ingredient,
			this.inventoryLots,
			this.ingredientServings
		);
		if (stockHint) {
			nameCell.createEl("span", { cls: "part-remaining-hint", text: stockHint });
		}

		const macros = calculatePartMacros(part, this.ingredients, this.ingredientServings);
		this.appendPartMacroCells(row, macros);

		const actionsCell = row.createEl("td", { cls: "col-actions" });
		if (part.quantity > 0) {
			const partDisplayName = ingredient
				? getIngredientDisplayName(ingredient)
				: part.ingredient.replace(/_/g, " ");
			mountOverflowMenu(actionsCell, {
				label: `Actions for ${partDisplayName}`,
				items: [
					{
						label: "Eat",
						icon: "utensils",
						onClick: () => this.openLogEntryModal(slot, entry, partIndex),
					},
					{
						label: "Delete",
						icon: "trash-2",
						danger: true,
						confirmMessage: `Remove "${partDisplayName}" from "${entry.name}"?`,
						onClick: () => this.deletePart(slot, entry, partIndex, true),
					},
				],
			});
		}
	}

	private async toggleEntryShow(entry: SlotEntry, show: boolean) {
		entry.show = show;
		await this.saveDayPlan();
		this.renderContent();
	}

	private async deleteMealTime(slot: MealSlot, skipConfirm = false) {
		if (!this.dayPlan) return;
		const label = slot.status === "logged" ? "logged meal time" : "meal time";
		if (!skipConfirm && !confirm(`Delete ${label} "${slot.name}"?`)) return;

		this.dayPlan.slots = this.dayPlan.slots.filter(s => s.id !== slot.id);
		await this.saveDayPlan();
		this.renderContent();
		new Notice(`Deleted ${label}: ${slot.name}`);
	}

	private async deleteEntry(slot: MealSlot, entry: SlotEntry, skipConfirm = false) {
		if (!skipConfirm && !confirm(`Delete "${entry.name}"?`)) return;

		slot.entries = slot.entries.filter(e => e.id !== entry.id);
		if (slot.entries.length === 0) {
			this.dayPlan!.slots = this.dayPlan!.slots.filter(s => s.id !== slot.id);
		}
		await this.saveDayPlan();
		this.renderContent();
		new Notice(`Deleted: ${entry.name}`);
	}

	private async deletePart(
		slot: MealSlot,
		entry: SlotEntry,
		partIndex: number,
		skipConfirm = false
	) {
		const part = entry.parts[partIndex];
		if (!part) return;

		const ingredient = this.ingredients.find(i => i.ingredient === part.ingredient);
		const name = ingredient
			? getIngredientDisplayName(ingredient)
			: part.ingredient.replace(/_/g, " ");

		if (!skipConfirm && !confirm(`Remove "${name}" from "${entry.name}"?`)) return;

		entry.parts.splice(partIndex, 1);
		await this.saveDayPlan();
		this.renderContent();
		new Notice(`Removed ${name}`);
	}

	private openEditLogMealTimeModal(slot: MealSlot) {
		const modal = new EditLogMealTimeModal(
			this.plugin.app,
			slot,
			this.ingredients,
			this.ingredientServings,
			async (updatedSlot) => {
				if (updatedSlot.entries.length === 0) {
					this.dayPlan!.slots = this.dayPlan!.slots.filter(s => s.id !== slot.id);
				} else {
					const index = this.dayPlan?.slots.findIndex(s => s.id === slot.id);
					if (index !== undefined && index >= 0 && this.dayPlan) {
						this.dayPlan.slots[index] = updatedSlot;
					}
				}
				await this.saveDayPlan();
				this.renderContent();
				new Notice(`Updated: ${updatedSlot.name}`);
			},
			async () => {
				await this.deleteMealTime(slot, true);
			}
		);
		modal.open();
	}

	private async addTemplateMealToSlot(slot: MealSlot, template: MealTemplate, servings: number) {
		slot.entries.push(entryFromTemplate(template, servings));
		await this.saveDayPlan();
		this.renderContent();
		const countLabel = servings === 1 ? "" : ` ×${servings}`;
		new Notice(`Added: ${template.name}${countLabel}`);
	}

	private async addEmptyMealToSlot(slot: MealSlot, name: string) {
		const entry = entryFromMealName(name);
		slot.entries.push(entry);
		this.pendingMealPickerEntryId = entry.id;
		await this.saveDayPlan();
		this.renderContent();
		new Notice(`Added meal: ${name} — add ingredients below`);
	}

	private openSaveAsTemplate(entry: SlotEntry) {
		if (entry.parts.length === 0) {
			new Notice("Add at least one ingredient before saving as template");
			return;
		}
		const modal = new SaveAsTemplateModal(
			this.plugin.app,
			entry,
			entry.templateId,
			async (name, updateExisting) => {
				if (updateExisting && entry.templateId) {
					const idx = this.templates.templates.findIndex(t => t.id === entry.templateId);
					if (idx >= 0) {
						this.templates.templates[idx] = {
							...this.templates.templates[idx],
							name,
							parts: entry.parts.map(p => ({ ...p }))
						};
					} else {
						const template = createMealTemplate(name, entry.parts.map(p => ({ ...p })));
						this.templates.templates.push(template);
						entry.templateId = template.id;
					}
				} else {
					const template = createMealTemplate(name, entry.parts.map(p => ({ ...p })));
					this.templates.templates.push(template);
					entry.templateId = template.id;
					entry.name = name;
				}
				await this.saveTemplates();
				await this.saveDayPlan();
				this.renderContent();
				new Notice(`Saved template: ${name}`);
			}
		);
		modal.open();
	}

	private openTemplateBrowser(onPick?: (template: MealTemplate, servings: number) => Promise<void>) {
		const modal = new TemplateBrowserModal(this.plugin.app, this.plugin, {
			onPick: onPick
		});
		modal.open();
	}

	private openLogEntryModal(slot: MealSlot, entry: SlotEntry, partIndex?: number) {
		if (!this.dayPlan) return;
		const modal = new LogEntryModal(
			this.plugin.app,
			slot,
			entry,
			this.ingredients,
			this.ingredientServings,
			this.inventoryLots,
			this.dayPlan,
			partIndex,
			async (plan, lots, warnings, updateInventory) => {
				this.dayPlan = plan;
				if (updateInventory) {
					this.inventoryLots = lots;
				}
				this.snapshotTargets();
				await this.saveDayPlan();
				if (updateInventory) {
					await this.saveInventoryLots();
				}
				this.renderContent();
				new Notice(`Logged: ${entry.name}`);
				warnings.forEach(w => new Notice(w, 5000));
			},
			this.getDayRolloverMinutes()
		);
		modal.open();
	}

	private openLogAllModal(slot: MealSlot) {
		if (!this.dayPlan) return;
		const modal = new LogAllRemainingModal(
			this.plugin.app,
			slot,
			this.ingredients,
			this.ingredientServings,
			this.inventoryLots,
			this.dayPlan,
			async (plan, lots, warnings, updateInventory) => {
				this.dayPlan = plan;
				if (updateInventory) {
					this.inventoryLots = lots;
				}
				this.snapshotTargets();
				await this.saveDayPlan();
				if (updateInventory) {
					await this.saveInventoryLots();
				}
				this.renderContent();
				new Notice(`Logged all: ${slot.name}`);
				warnings.forEach(w => new Notice(w, 5000));
			},
			this.getDayRolloverMinutes()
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

		const rollover = this.getDayRolloverMinutes();
		const loggedSlots = plan.slots
			.filter(s => s.status === "logged")
			.sort((a, b) => compareLoggedTimesOnDietDay(a.loggedAt, b.loggedAt, rollover));
		const plannedSlots = plan.slots
			.filter(s => s.status === "planned")
			.sort((a, b) => this.compareSlotTimes(a.plannedTime, b.plannedTime));
		
		if (loggedSlots.length > 0) {
			md += `## Logged\n\n`;
			for (const slot of loggedSlots) {
				const timeLabel = formatLoggedTimeOnDietDay(slot.loggedAt, rollover);
				md += `### ${resolveLoggedSlotDisplayName(slot, this.ingredients)} (${timeLabel})\n`;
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

		const { eaten, projected: planned } = calculateDayTotals(plan, this.ingredients, this.ingredientServings);

		md += `## Totals\n\n`;
		md += `| | kcal | Protein | Fat | Carbs | Fiber |\n`;
		md += `|---|---|---|---|---|---|\n`;
		md += `| **Eaten** | ${formatMacroValue(eaten.kcal, 0)} | ${formatMacroValue(eaten.protein)}g | ${formatMacroValue(eaten.fat)}g | ${formatMacroValue(eaten.carbs)}g | ${formatMacroValue(eaten.fiber)}g |\n`;
		md += `| **Planned** | ${formatMacroValue(planned.kcal, 0)} | ${formatMacroValue(planned.protein)}g | ${formatMacroValue(planned.fat)}g | ${formatMacroValue(planned.carbs)}g | ${formatMacroValue(planned.fiber)}g |\n`;
		const alcoholTotals = getDayAlcoholTotals(eaten, planned);
		if (alcoholTotals) {
			const hasExtraPlanned = alcoholTotals.projected > alcoholTotals.consumed + 0.01;
			if (hasExtraPlanned) {
				md += `\n**${formatMacroValue(alcoholTotals.consumed)}g** (${formatMacroValue(alcoholTotals.projected)}g)\n`;
			} else {
				md += `\n**${formatMacroValue(alcoholTotals.consumed)}g**\n`;
			}
		}

		return md;
	}

	private generateSlotMarkdown(slot: MealSlot): string {
		let md = "";

		for (const entry of slot.entries) {
			if (!entry.show) continue;
			md += `**${resolveSlotEntryDisplayName(entry, this.ingredients)}**\n\n`;

			md += `| Ingredient | kcal | P | F | C | Fb |\n`;
			md += `|---|---:|---:|---:|---:|---:|\n`;

			for (const part of entry.parts) {
				const macros = calculatePartMacros(part, this.ingredients, this.ingredientServings);
				const name = formatPartDisplayLine(part, this.ingredients, this.ingredientServings);
				if (macros) {
					md += `| ${name} | ${formatMacroValue(macros.kcal, 0)} | ${formatMacroValue(macros.protein)} | ${formatMacroValue(macros.fat)} | ${formatMacroValue(macros.carbs)} | ${formatMacroValue(macros.fiber)} |\n`;
				} else {
					md += `| ${name} | ? | ? | ? | ? | ? |\n`;
				}
			}

			const entryMacros = calculateEntryMacros(entry, this.ingredients, this.ingredientServings);
			md += `| **Subtotal** | **${formatMacroValue(entryMacros.kcal, 0)}** | **${formatMacroValue(entryMacros.protein)}** | **${formatMacroValue(entryMacros.fat)}** | **${formatMacroValue(entryMacros.carbs)}** | **${formatMacroValue(entryMacros.fiber)}** |\n`;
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
