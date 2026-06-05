import { Modal, Notice } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { mountDeleteButton, mountIconButton } from "../ui/diet-actions";
import { mountPhaseTargetsForm } from "../ui/phase-targets-form";
import { 
	type TargetPhase, parseTargetsCSV, formatTargetsCSV, createDefaultTargetPhases 
} from "@diet-tracker/core";
import { type MacroTargets } from "../settings";

function cloneMacroTargets(targets: MacroTargets): MacroTargets {
	return JSON.parse(JSON.stringify(targets)) as MacroTargets;
}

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

		if (this.options.showPageTitle !== false) {
			const header = this.widgetEl.createEl("div", { cls: "phases-header" });
			header.createEl("h1", { text: "Target Phases" });
		}

		if (this.phases.length === 0) {
			const empty = this.widgetEl.createEl("div", { cls: "empty-message" });
			empty.createEl("p", { text: "No target phases defined yet." });
			empty.createEl("p", { text: "Create a new phase below, or start from a default set." });
			
			const defaultBtn = empty.createEl("button", { cls: "action-btn", text: "Create Default Phases" });
			defaultBtn.addEventListener("click", () => this.createDefaultPhases());
		} else {
			const groupedByPhase = this.groupByPhase();
			for (const [phaseName, phaseEntries] of Object.entries(groupedByPhase)) {
				this.renderPhaseGroup(phaseName, phaseEntries);
			}
		}

		const footer = this.widgetEl.createEl("div", { cls: "phases-footer" });
		const addBtn = footer.createEl("button", { cls: "action-btn primary", text: "+ New Phase" });
		addBtn.addEventListener("click", () => this.openAddPhaseModal());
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
		
		mountIconButton(cardActions, {
			label: `Edit phase ${phaseName}`,
			icon: "pencil",
			onClick: () => this.openEditPhaseModal(entries),
		});

		if (isActive) {
			const endBtn = cardActions.createEl("button", { cls: "phase-action-btn", text: "End Phase" });
			endBtn.addEventListener("click", () => this.endPhase(entries));
		}

		mountDeleteButton(cardActions, {
			label: `Delete phase ${phaseName}`,
			confirmMessage: `Delete phase "${phaseName}"?`,
			onDelete: () => this.deletePhase(entries),
		});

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

	private getTemplateTargetsForNewPhase(): { rest: MacroTargets; training: MacroTargets } {
		const defaultPhases = createDefaultTargetPhases();
		const fallback = {
			rest: defaultPhases.find(p => p.dayType === "rest")!.targets,
			training: defaultPhases.find(p => p.dayType === "training")!.targets,
		};

		const templateEntries = this.findTemplatePhaseEntries();
		if (!templateEntries) {
			return {
				rest: cloneMacroTargets(fallback.rest),
				training: cloneMacroTargets(fallback.training),
			};
		}

		const restEntry = templateEntries.find(e => e.dayType === "rest");
		const trainingEntry = templateEntries.find(e => e.dayType === "training");
		return {
			rest: cloneMacroTargets(restEntry?.targets ?? fallback.rest),
			training: cloneMacroTargets(trainingEntry?.targets ?? fallback.training),
		};
	}

	/** Active phase first, otherwise the phase with the latest start date. */
	private findTemplatePhaseEntries(): TargetPhase[] | null {
		const groups = Object.values(this.groupByPhase());
		if (groups.length === 0) return null;

		const active = groups.filter(entries => !entries[0].endDate);
		if (active.length > 0) {
			active.sort((a, b) => b[0].startDate.localeCompare(a[0].startDate));
			return active[0];
		}

		groups.sort((a, b) => b[0].startDate.localeCompare(a[0].startDate));
		return groups[0];
	}

	private openAddPhaseModal() {
		const { rest, training } = this.getTemplateTargetsForNewPhase();
		const modal = new AddPhaseModal(
			this.plugin.app,
			rest,
			training,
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
	private restDefaults: MacroTargets;
	private trainingDefaults: MacroTargets;
	private onSave: (phaseName: string, startDate: string, restTargets: MacroTargets, trainingTargets: MacroTargets) => Promise<void>;

	constructor(
		app: any,
		restDefaults: MacroTargets,
		trainingDefaults: MacroTargets,
		onSave: (phaseName: string, startDate: string, restTargets: MacroTargets, trainingTargets: MacroTargets) => Promise<void>
	) {
		super(app);
		this.restDefaults = restDefaults;
		this.trainingDefaults = trainingDefaults;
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
		const restTargets = mountPhaseTargetsForm(contentEl, this.restDefaults);

		contentEl.createEl("h3", { text: "Training Day Targets" });
		const trainingTargets = mountPhaseTargetsForm(contentEl, this.trainingDefaults);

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
		const restTargets = mountPhaseTargetsForm(contentEl, this.restDefaults);

		contentEl.createEl("h3", { text: "Training Day Targets" });
		const trainingTargets = mountPhaseTargetsForm(contentEl, this.trainingDefaults);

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

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}
