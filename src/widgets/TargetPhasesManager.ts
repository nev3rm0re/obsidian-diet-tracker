import { Modal, Notice } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { 
	type TargetPhase, parseTargetsCSV, formatTargetsCSV, createDefaultTargetPhases 
} from "../utils/targets-csv";
import { type MacroTargets } from "../settings";

export class TargetPhasesManager {
	private container: HTMLElement;
	private plugin: DietTrackerPlugin;
	private options: { showPageTitle?: boolean };
	private widgetEl: HTMLElement | null = null;
	private phases: TargetPhase[] = [];
	private fileWatcherRef: any = null;
	private refreshTimeout: NodeJS.Timeout | null = null;

	constructor(
		container: HTMLElement,
		plugin: DietTrackerPlugin,
		options: { showPageTitle?: boolean } = {}
	) {
		this.container = container;
		this.plugin = plugin;
		this.options = options;
	}

	async render() {
		await this.loadPhases();
		this.renderContent();
		this.registerFileWatcher();
	}

	private registerFileWatcher() {
		this.fileWatcherRef = this.plugin.app.vault.on("modify", (file) => {
			if (file.path === this.plugin.settings.targetsFilePath) {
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
			await this.loadPhases();
			this.renderContent();
		}, 300);
	}

	private async loadPhases() {
		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.plugin.settings.targetsFilePath);
			if (file) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.phases = parseTargetsCSV(content);
			} else {
				this.phases = [];
			}
		} catch {
			this.phases = [];
		}
	}

	private async savePhases() {
		const content = formatTargetsCSV(this.phases);
		const path = this.plugin.settings.targetsFilePath;
		
		const file = this.plugin.app.vault.getAbstractFileByPath(path);
		if (file) {
			await this.plugin.app.vault.modify(file as any, content);
		} else {
			await this.ensureDirectoryExists(path);
			await this.plugin.app.vault.create(path, content);
		}
	}

	private async ensureDirectoryExists(filePath: string) {
		const parts = filePath.split("/");
		parts.pop();
		const dirPath = parts.join("/");
		
		if (dirPath) {
			const dir = this.plugin.app.vault.getAbstractFileByPath(dirPath);
			if (!dir) {
				await this.plugin.app.vault.createFolder(dirPath);
			}
		}
	}

	private renderContent() {
		if (this.widgetEl) {
			this.widgetEl.remove();
		}

		this.widgetEl = this.container.createEl("div", { cls: "target-phases-manager" });

		const header = this.widgetEl.createEl("div", {
			cls: `phases-header${this.options.showPageTitle === false ? " phases-header--embedded" : ""}`,
		});

		if (this.options.showPageTitle !== false) {
			header.createEl("h1", { text: "Target Phases" });
		}

		const addBtn = header.createEl("button", { cls: "action-btn primary", text: "+ New Phase" });
		addBtn.addEventListener("click", () => this.openAddPhaseModal());

		if (this.phases.length === 0) {
			const empty = this.widgetEl.createEl("div", { cls: "empty-message" });
			empty.createEl("p", { text: "No target phases defined yet." });
			empty.createEl("p", { text: "Click '+ New Phase' to create your first phase, or create a default set." });
			
			const defaultBtn = empty.createEl("button", { cls: "action-btn", text: "Create Default Phases" });
			defaultBtn.addEventListener("click", () => this.createDefaultPhases());
			return;
		}

		const groupedByPhase = this.groupByPhase();
		
		for (const [phaseName, phaseEntries] of Object.entries(groupedByPhase)) {
			this.renderPhaseGroup(phaseName, phaseEntries);
		}
	}

	private groupByPhase(): Record<string, TargetPhase[]> {
		const groups: Record<string, TargetPhase[]> = {};
		
		for (const phase of this.phases) {
			const key = `${phase.phase}|${phase.startDate}|${phase.endDate || ""}`;
			if (!groups[key]) {
				groups[key] = [];
			}
			groups[key].push(phase);
		}
		
		return groups;
	}

	private renderPhaseGroup(key: string, entries: TargetPhase[]) {
		if (!this.widgetEl) return;

		const [phaseName, startDate, endDate] = key.split("|");
		const isActive = !endDate;

		const card = this.widgetEl.createEl("div", { cls: `phase-card ${isActive ? "active" : ""}` });

		const cardHeader = card.createEl("div", { cls: "phase-card-header" });
		cardHeader.createEl("span", { cls: "phase-name", text: phaseName });
		
		const dateRange = endDate 
			? `${startDate} → ${endDate}`
			: `${startDate} → current`;
		cardHeader.createEl("span", { cls: "phase-dates", text: dateRange });

		if (isActive) {
			cardHeader.createEl("span", { cls: "phase-badge", text: "Active" });
		}

		const cardActions = cardHeader.createEl("div", { cls: "phase-actions" });
		
		const editBtn = cardActions.createEl("button", { cls: "phase-action-btn", text: "Edit" });
		editBtn.addEventListener("click", () => this.openEditPhaseModal(entries));

		if (isActive) {
			const endBtn = cardActions.createEl("button", { cls: "phase-action-btn", text: "End Phase" });
			endBtn.addEventListener("click", () => this.endPhase(entries));
		}

		const deleteBtn = cardActions.createEl("button", { cls: "phase-action-btn danger", text: "Delete" });
		deleteBtn.addEventListener("click", () => this.deletePhase(entries));

		const targetsTable = card.createEl("table", { cls: "phase-targets-table" });
		
		const thead = targetsTable.createEl("thead");
		const headerRow = thead.createEl("tr");
		headerRow.createEl("th", { text: "Day Type" });
		headerRow.createEl("th", { text: "kcal" });
		headerRow.createEl("th", { text: "Protein" });
		headerRow.createEl("th", { text: "Fat" });
		headerRow.createEl("th", { text: "Carbs" });
		headerRow.createEl("th", { text: "Fiber" });

		const tbody = targetsTable.createEl("tbody");
		
		for (const entry of entries) {
			const row = tbody.createEl("tr");
			row.createEl("td", { text: entry.dayType });
			row.createEl("td", { text: this.formatTarget(entry.targets.kcal) });
			row.createEl("td", { text: this.formatTarget(entry.targets.protein) + "g" });
			row.createEl("td", { text: this.formatTarget(entry.targets.fat) + "g" });
			row.createEl("td", { text: this.formatTarget(entry.targets.carbs) + "g" });
			row.createEl("td", { text: this.formatTarget(entry.targets.fiber) + "g" });
		}
	}

	private formatTarget(target: { min: number; max: number | null }): string {
		if (target.max === null) return `${target.min}+`;
		if (target.min === target.max) return `${target.min}`;
		return `${target.min}-${target.max}`;
	}

	private async createDefaultPhases() {
		this.phases = createDefaultTargetPhases();
		await this.savePhases();
		this.renderContent();
		new Notice("Created default target phases");
	}

	private openAddPhaseModal() {
		const modal = new AddPhaseModal(
			this.plugin.app,
			async (phaseName, startDate, restTargets, trainingTargets) => {
				this.phases.push({
					startDate,
					endDate: null,
					phase: phaseName,
					dayType: "rest",
					targets: restTargets
				});
				this.phases.push({
					startDate,
					endDate: null,
					phase: phaseName,
					dayType: "training",
					targets: trainingTargets
				});
				
				await this.savePhases();
				this.renderContent();
				new Notice(`Created phase: ${phaseName}`);
			}
		);
		modal.open();
	}

	private openEditPhaseModal(entries: TargetPhase[]) {
		const restEntry = entries.find(e => e.dayType === "rest");
		const trainingEntry = entries.find(e => e.dayType === "training");
		const defaultPhases = createDefaultTargetPhases();
		const defaultRest = defaultPhases.find(p => p.dayType === "rest")!.targets;
		const defaultTraining = defaultPhases.find(p => p.dayType === "training")!.targets;

		const modal = new EditPhaseModal(
			this.plugin.app,
			entries[0].phase,
			entries[0].startDate,
			restEntry?.targets || defaultRest,
			trainingEntry?.targets || defaultTraining,
			async (phaseName, startDate, restTargets, trainingTargets) => {
				for (const entry of entries) {
					entry.phase = phaseName;
					entry.startDate = startDate;
					if (entry.dayType === "rest") {
						entry.targets = restTargets;
					} else {
						entry.targets = trainingTargets;
					}
				}
				
				await this.savePhases();
				this.renderContent();
				new Notice(`Updated phase: ${phaseName}`);
			}
		);
		modal.open();
	}

	private async endPhase(entries: TargetPhase[]) {
		const today = new Date().toISOString().split("T")[0];
		
		for (const entry of entries) {
			entry.endDate = today;
		}
		
		await this.savePhases();
		this.renderContent();
		new Notice(`Ended phase: ${entries[0].phase}`);
	}

	private async deletePhase(entries: TargetPhase[]) {
		if (!confirm(`Delete phase "${entries[0].phase}"?`)) return;

		const entriesToRemove = new Set(entries);
		this.phases = this.phases.filter(p => !entriesToRemove.has(p));
		
		await this.savePhases();
		this.renderContent();
		new Notice(`Deleted phase: ${entries[0].phase}`);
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

class AddPhaseModal extends Modal {
	private onSave: (phaseName: string, startDate: string, restTargets: MacroTargets, trainingTargets: MacroTargets) => Promise<void>;

	constructor(app: any, onSave: (phaseName: string, startDate: string, restTargets: MacroTargets, trainingTargets: MacroTargets) => Promise<void>) {
		super(app);
		this.onSave = onSave;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("add-phase-modal");
		contentEl.createEl("h2", { text: "New Target Phase" });

		const form = contentEl.createEl("div", { cls: "phase-form" });

		const nameGroup = form.createEl("div", { cls: "input-group" });
		nameGroup.createEl("label", { text: "Phase name *" });
		const nameInput = nameGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		nameInput.placeholder = "e.g., Cut, Bulk, Maintenance";

		const dateGroup = form.createEl("div", { cls: "input-group" });
		dateGroup.createEl("label", { text: "Start date *" });
		const dateInput = dateGroup.createEl("input", { type: "date" }) as HTMLInputElement;
		dateInput.value = new Date().toISOString().split("T")[0];

		contentEl.createEl("h3", { text: "Rest Day Targets" });
		const restTargets = this.renderTargetsForm(contentEl, {
			kcal: { min: 2500, max: 2500 },
			protein: { min: 150, max: 200 },
			fat: { min: 60, max: 80 },
			carbs: { min: 250, max: null },
			fiber: { min: 30, max: 40 }
		});

		contentEl.createEl("h3", { text: "Training Day Targets" });
		const trainingTargets = this.renderTargetsForm(contentEl, {
			kcal: { min: 3000, max: 3000 },
			protein: { min: 150, max: 200 },
			fat: { min: 60, max: 80 },
			carbs: { min: 350, max: null },
			fiber: { min: 30, max: 40 }
		});

		const actions = contentEl.createEl("div", { cls: "modal-actions" });

		const saveBtn = actions.createEl("button", { cls: "mod-cta", text: "Create Phase" });
		saveBtn.addEventListener("click", async () => {
			if (!nameInput.value.trim()) {
				new Notice("Phase name is required");
				return;
			}
			if (!dateInput.value) {
				new Notice("Start date is required");
				return;
			}

			await this.onSave(
				nameInput.value.trim(),
				dateInput.value,
				restTargets.getTargets(),
				trainingTargets.getTargets()
			);
			this.close();
		});

		const cancelBtn = actions.createEl("button", { text: "Cancel" });
		cancelBtn.addEventListener("click", () => this.close());
	}

	private renderTargetsForm(container: HTMLElement, defaults: MacroTargets): { getTargets: () => MacroTargets } {
		const form = container.createEl("div", { cls: "targets-form" });
		
		const inputs: Record<string, { min: HTMLInputElement; max: HTMLInputElement }> = {};
		
		const macros = [
			{ key: "kcal", label: "Calories", unit: "" },
			{ key: "protein", label: "Protein", unit: "g" },
			{ key: "fat", label: "Fat", unit: "g" },
			{ key: "carbs", label: "Carbs", unit: "g" },
			{ key: "fiber", label: "Fiber", unit: "g" }
		];

		for (const macro of macros) {
			const row = form.createEl("div", { cls: "target-row" });
			row.createEl("label", { text: macro.label });
			
			const minInput = row.createEl("input", { type: "number", cls: "target-input" }) as HTMLInputElement;
			minInput.value = String((defaults as any)[macro.key].min);
			minInput.placeholder = "min";
			
			row.createEl("span", { text: "–" });
			
			const maxInput = row.createEl("input", { type: "number", cls: "target-input" }) as HTMLInputElement;
			const maxVal = (defaults as any)[macro.key].max;
			maxInput.value = maxVal !== null ? String(maxVal) : "";
			maxInput.placeholder = "max (optional)";
			
			if (macro.unit) {
				row.createEl("span", { text: macro.unit });
			}
			
			inputs[macro.key] = { min: minInput, max: maxInput };
		}

		return {
			getTargets: () => ({
				kcal: { min: Number(inputs.kcal.min.value) || 0, max: inputs.kcal.max.value ? Number(inputs.kcal.max.value) : null },
				protein: { min: Number(inputs.protein.min.value) || 0, max: inputs.protein.max.value ? Number(inputs.protein.max.value) : null },
				fat: { min: Number(inputs.fat.min.value) || 0, max: inputs.fat.max.value ? Number(inputs.fat.max.value) : null },
				carbs: { min: Number(inputs.carbs.min.value) || 0, max: inputs.carbs.max.value ? Number(inputs.carbs.max.value) : null },
				fiber: { min: Number(inputs.fiber.min.value) || 0, max: inputs.fiber.max.value ? Number(inputs.fiber.max.value) : null }
			})
		};
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class EditPhaseModal extends Modal {
	private phaseName: string;
	private startDate: string;
	private restDefaults: MacroTargets;
	private trainingDefaults: MacroTargets;
	private onSave: (phaseName: string, startDate: string, restTargets: MacroTargets, trainingTargets: MacroTargets) => Promise<void>;

	constructor(
		app: any,
		phaseName: string,
		startDate: string,
		restDefaults: MacroTargets,
		trainingDefaults: MacroTargets,
		onSave: (phaseName: string, startDate: string, restTargets: MacroTargets, trainingTargets: MacroTargets) => Promise<void>
	) {
		super(app);
		this.phaseName = phaseName;
		this.startDate = startDate;
		this.restDefaults = restDefaults;
		this.trainingDefaults = trainingDefaults;
		this.onSave = onSave;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("edit-phase-modal");
		contentEl.createEl("h2", { text: "Edit Target Phase" });

		const form = contentEl.createEl("div", { cls: "phase-form" });

		const nameGroup = form.createEl("div", { cls: "input-group" });
		nameGroup.createEl("label", { text: "Phase name *" });
		const nameInput = nameGroup.createEl("input", { type: "text" }) as HTMLInputElement;
		nameInput.value = this.phaseName;

		const dateGroup = form.createEl("div", { cls: "input-group" });
		dateGroup.createEl("label", { text: "Start date *" });
		const dateInput = dateGroup.createEl("input", { type: "date" }) as HTMLInputElement;
		dateInput.value = this.startDate;

		contentEl.createEl("h3", { text: "Rest Day Targets" });
		const restTargets = this.renderTargetsForm(contentEl, this.restDefaults);

		contentEl.createEl("h3", { text: "Training Day Targets" });
		const trainingTargets = this.renderTargetsForm(contentEl, this.trainingDefaults);

		const actions = contentEl.createEl("div", { cls: "modal-actions" });

		const saveBtn = actions.createEl("button", { cls: "mod-cta", text: "Save Changes" });
		saveBtn.addEventListener("click", async () => {
			if (!nameInput.value.trim()) {
				new Notice("Phase name is required");
				return;
			}
			if (!dateInput.value) {
				new Notice("Start date is required");
				return;
			}

			await this.onSave(
				nameInput.value.trim(),
				dateInput.value,
				restTargets.getTargets(),
				trainingTargets.getTargets()
			);
			this.close();
		});

		const cancelBtn = actions.createEl("button", { text: "Cancel" });
		cancelBtn.addEventListener("click", () => this.close());
	}

	private renderTargetsForm(container: HTMLElement, defaults: MacroTargets): { getTargets: () => MacroTargets } {
		const form = container.createEl("div", { cls: "targets-form" });
		
		const inputs: Record<string, { min: HTMLInputElement; max: HTMLInputElement }> = {};
		
		const macros = [
			{ key: "kcal", label: "Calories", unit: "" },
			{ key: "protein", label: "Protein", unit: "g" },
			{ key: "fat", label: "Fat", unit: "g" },
			{ key: "carbs", label: "Carbs", unit: "g" },
			{ key: "fiber", label: "Fiber", unit: "g" }
		];

		for (const macro of macros) {
			const row = form.createEl("div", { cls: "target-row" });
			row.createEl("label", { text: macro.label });
			
			const minInput = row.createEl("input", { type: "number", cls: "target-input" }) as HTMLInputElement;
			minInput.value = String((defaults as any)[macro.key].min);
			minInput.placeholder = "min";
			
			row.createEl("span", { text: "–" });
			
			const maxInput = row.createEl("input", { type: "number", cls: "target-input" }) as HTMLInputElement;
			const maxVal = (defaults as any)[macro.key].max;
			maxInput.value = maxVal !== null ? String(maxVal) : "";
			maxInput.placeholder = "max (optional)";
			
			if (macro.unit) {
				row.createEl("span", { text: macro.unit });
			}
			
			inputs[macro.key] = { min: minInput, max: maxInput };
		}

		return {
			getTargets: () => ({
				kcal: { min: Number(inputs.kcal.min.value) || 0, max: inputs.kcal.max.value ? Number(inputs.kcal.max.value) : null },
				protein: { min: Number(inputs.protein.min.value) || 0, max: inputs.protein.max.value ? Number(inputs.protein.max.value) : null },
				fat: { min: Number(inputs.fat.min.value) || 0, max: inputs.fat.max.value ? Number(inputs.fat.max.value) : null },
				carbs: { min: Number(inputs.carbs.min.value) || 0, max: inputs.carbs.max.value ? Number(inputs.carbs.max.value) : null },
				fiber: { min: Number(inputs.fiber.min.value) || 0, max: inputs.fiber.max.value ? Number(inputs.fiber.max.value) : null }
			})
		};
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}
