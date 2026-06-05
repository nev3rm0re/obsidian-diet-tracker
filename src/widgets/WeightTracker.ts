import { Modal, Notice } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { parseWeightCSV, formatWeightCSV, type WeightEntry } from "@diet-tracker/core";

export class WeightTrackerWidget {
	private container: HTMLElement;
	private plugin: DietTrackerPlugin;
	private widgetEl: HTMLElement | null = null;
	private entries: WeightEntry[] = [];
	private statsContainer: HTMLElement | null = null;
	private chartContainer: HTMLElement | null = null;
	private tableContainer: HTMLElement | null = null;
	private formContainer: HTMLElement | null = null;
	private chartDays: 7 | 14 = 7;

	constructor(container: HTMLElement, plugin: DietTrackerPlugin) {
		this.container = container;
		this.plugin = plugin;
	}

	private get weightsFilePath(): string {
		return this.plugin.settings.weightsFilePath;
	}

	async render() {
		this.widgetEl = this.container.createEl("div", { cls: "widget weight-tracker-widget" });
		
		const header = this.widgetEl.createEl("div", { cls: "widget-header" });
		header.createEl("h2", { text: "Weight Tracker" });
		
		const refreshBtn = header.createEl("button", { cls: "widget-refresh-btn", text: "↻" });
		refreshBtn.addEventListener("click", () => this.refresh());

		const content = this.widgetEl.createEl("div", { cls: "widget-content" });
		
		this.statsContainer = content.createEl("div", { cls: "stats-section" });
		this.chartContainer = content.createEl("div", { cls: "chart-section" });
		this.tableContainer = content.createEl("div", { cls: "table-section" });
		this.formContainer = content.createEl("div", { cls: "form-section" });
		
		await this.loadData();
		this.renderStats();
		this.renderChart();
		this.renderTable();
		this.renderInputForm();
	}

	private async loadData() {
		try {
			const file = this.plugin.app.vault.getAbstractFileByPath(this.weightsFilePath);
			if (file && "read" in this.plugin.app.vault) {
				const content = await this.plugin.app.vault.cachedRead(file as any);
				this.entries = parseWeightCSV(content);
			}
		} catch (e) {
			this.entries = [];
		}
	}

	private renderStats() {
		if (!this.statsContainer) return;
		this.statsContainer.empty();
		
		const statsGrid = this.statsContainer.createEl("div", { cls: "stats-grid" });

		const currentWeight = this.getCurrentWeight();
		const avg7Day = this.get7DayAverage();

		const currentCard = statsGrid.createEl("div", { cls: "stat-card" });
		currentCard.createEl("div", { cls: "stat-label", text: "Current Weight" });
		currentCard.createEl("div", { 
			cls: "stat-value", 
			text: currentWeight !== null ? `${currentWeight.toFixed(2)} kg` : "No data" 
		});
		if (this.entries.length > 0) {
			const latestEntry = this.entries[this.entries.length - 1];
			currentCard.createEl("div", { 
				cls: "stat-date", 
				text: latestEntry.date 
			});
		}

		const avgCard = statsGrid.createEl("div", { cls: "stat-card" });
		avgCard.createEl("div", { cls: "stat-label", text: "7-Day Average" });
		avgCard.createEl("div", { 
			cls: "stat-value", 
			text: avg7Day !== null ? `${avg7Day.toFixed(2)} kg` : "Not enough data" 
		});

		if (currentWeight !== null && avg7Day !== null) {
			const diff = currentWeight - avg7Day;
			const trendCard = statsGrid.createEl("div", { cls: "stat-card" });
			trendCard.createEl("div", { cls: "stat-label", text: "Trend" });
			trendCard.createEl("div", { 
				cls: `stat-value trend-${diff > 0 ? 'up' : diff < 0 ? 'down' : 'neutral'}`,
				text: `${diff > 0 ? '+' : ''}${diff.toFixed(2)} kg`
			});
		}
	}

	private renderChart() {
		if (!this.chartContainer) return;
		this.chartContainer.empty();

		const chartData = this.getLastNDaysData(this.chartDays);
		if (chartData.length === 0) {
			this.chartContainer.createEl("div", { 
				cls: "chart-empty", 
				text: "No data to display chart" 
			});
			return;
		}

		const chartWrapper = this.chartContainer.createEl("div", { cls: "chart-wrapper" });

		const chartHeader = chartWrapper.createEl("div", { cls: "chart-header" });
		chartHeader.createEl("h3", { text: `Last ${this.chartDays} Days` });

		const rangeToggle = chartHeader.createEl("div", { cls: "chart-range-toggle" });
		for (const days of [7, 14] as const) {
			const btn = rangeToggle.createEl("button", {
				cls: `chart-range-btn${this.chartDays === days ? " active" : ""}`,
				text: `${days}d`
			});
			btn.addEventListener("click", () => {
				if (this.chartDays !== days) {
					this.chartDays = days;
					this.renderChart();
					this.renderTable();
				}
			});
		}

		const weights = chartData.map(d => d.weight);
		const minWeight = Math.floor(Math.min(...weights));
		const maxWeight = Math.ceil(Math.max(...weights));
		const range = maxWeight - minWeight || 1;

		const chartWidth = 400;
		const chartHeight = 150;
		const padding = { top: 20, right: 20, bottom: 30, left: 45 };
		const innerWidth = chartWidth - padding.left - padding.right;
		const innerHeight = chartHeight - padding.top - padding.bottom;

		const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		svg.setAttribute("viewBox", `0 0 ${chartWidth} ${chartHeight}`);
		svg.setAttribute("class", "weight-chart");

		const gridGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
		const gridLines = Math.min(range, 4);
		for (let i = 0; i <= gridLines; i++) {
			const y = padding.top + (innerHeight / gridLines) * i;
			const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
			line.setAttribute("x1", String(padding.left));
			line.setAttribute("y1", String(y));
			line.setAttribute("x2", String(chartWidth - padding.right));
			line.setAttribute("y2", String(y));
			line.setAttribute("class", "grid-line");
			gridGroup.appendChild(line);

			const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
			label.setAttribute("x", String(padding.left - 5));
			label.setAttribute("y", String(y + 4));
			label.setAttribute("class", "axis-label");
			label.setAttribute("text-anchor", "end");
			const value = maxWeight - (range / gridLines) * i;
			label.textContent = String(Math.round(value));
			gridGroup.appendChild(label);
		}
		svg.appendChild(gridGroup);

		const xStep = innerWidth / (chartData.length - 1 || 1);
		const points: { x: number; y: number; entry: typeof chartData[0] }[] = [];

		chartData.forEach((entry, i) => {
			const x = padding.left + i * xStep;
			const y = padding.top + innerHeight - ((entry.weight - minWeight) / range) * innerHeight;
			points.push({ x, y, entry });
		});

		if (points.length > 1) {
			const linePath = document.createElementNS("http://www.w3.org/2000/svg", "path");
			const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
			linePath.setAttribute("d", pathD);
			linePath.setAttribute("class", "weight-line");
			svg.appendChild(linePath);
		}

		const avgPoints = this.getRollingAveragePoints(chartData, minWeight, maxWeight, padding, innerWidth, innerHeight);
		if (avgPoints.length > 1) {
			const avgPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
			const avgPathD = avgPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
			avgPath.setAttribute("d", avgPathD);
			avgPath.setAttribute("class", "avg-line");
			svg.appendChild(avgPath);
		}

		points.forEach((p) => {
			const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
			circle.setAttribute("cx", String(p.x));
			circle.setAttribute("cy", String(p.y));
			circle.setAttribute("r", "5");
			circle.setAttribute("class", "weight-point");
			circle.style.cursor = "pointer";

			circle.addEventListener("click", () => {
				const entry = this.entries.find(e => e.date === p.entry.date);
				if (entry) {
					this.openEntryModal(entry);
				}
			});

			const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
			title.textContent = `${p.entry.date}: ${p.entry.weight.toFixed(2)} kg`;
			circle.appendChild(title);
			svg.appendChild(circle);
		});

		const labelInterval = chartData.length <= 7 ? 1 : 2;
		points.forEach((p, i) => {
			if (i % labelInterval === 0 || i === points.length - 1) {
				const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
				label.setAttribute("x", String(p.x));
				label.setAttribute("y", String(chartHeight - 8));
				label.setAttribute("class", "x-axis-label");
				label.setAttribute("text-anchor", "middle");
				const date = new Date(p.entry.date);
				label.textContent = `${date.getDate()}/${date.getMonth() + 1}`;
				svg.appendChild(label);
			}
		});

		chartWrapper.appendChild(svg);

		const legend = chartWrapper.createEl("div", { cls: "chart-legend" });
		legend.createEl("span", { cls: "legend-item weight-legend", text: "● Weight" });
		legend.createEl("span", { cls: "legend-item avg-legend", text: "― 7-day avg" });
	}

	private renderTable() {
		if (!this.tableContainer) return;
		this.tableContainer.empty();

		const chartData = this.getLastNDaysData(this.chartDays);
		if (chartData.length === 0) return;

		const tableWrapper = this.tableContainer.createEl("div", { cls: "table-wrapper" });
		
		const table = tableWrapper.createEl("table", { cls: "weight-table" });
		
		const thead = table.createEl("thead");
		const headerRow = thead.createEl("tr");
		headerRow.createEl("th", { text: "Date" });
		headerRow.createEl("th", { text: "Weight" });
		headerRow.createEl("th", { text: "Time" });
		headerRow.createEl("th", { text: "Notes" });

		const tbody = table.createEl("tbody");
		
		const reversedData = [...chartData].reverse();
		
		reversedData.forEach((dayData) => {
			const entry = this.entries.find(e => e.date === dayData.date);
			if (!entry) return;

			const row = tbody.createEl("tr", { cls: "weight-table-row" });
			row.style.cursor = "pointer";
			
			const dateCell = row.createEl("td");
			const date = new Date(entry.date);
			dateCell.textContent = date.toLocaleDateString("en-GB", { 
				weekday: "short", 
				day: "numeric", 
				month: "short" 
			});

			row.createEl("td", { text: `${entry.weight_kg.toFixed(2)} kg` });
			row.createEl("td", { text: entry.time === "protocol" ? "Morning" : entry.time });
			row.createEl("td", { text: entry.notes || "—", cls: "notes-cell" });

			row.addEventListener("click", () => {
				this.openEntryModal(entry);
			});
		});
	}

	private openEntryModal(entry: WeightEntry) {
		const modal = new WeightEntryModal(this.plugin.app, entry, this);
		modal.open();
	}

	async updateEntry(entry: WeightEntry) {
		const existingIndex = this.entries.findIndex(e => e.date === entry.date);
		if (existingIndex >= 0) {
			this.entries[existingIndex] = entry;
		}

		await this.saveEntries();
		this.renderStats();
		this.renderChart();
		this.renderTable();
	}

	async deleteEntry(date: string) {
		this.entries = this.entries.filter(e => e.date !== date);
		await this.saveEntries();
		this.renderStats();
		this.renderChart();
		this.renderTable();
		this.renderInputForm();
	}

	private async saveEntries() {
		const csvContent = formatWeightCSV(this.entries);
		const file = this.plugin.app.vault.getAbstractFileByPath(this.weightsFilePath);
		if (file) {
			await this.plugin.app.vault.modify(file as any, csvContent);
		} else {
			await this.ensureDirectoryExists(this.weightsFilePath);
			await this.plugin.app.vault.create(this.weightsFilePath, csvContent);
		}
	}

	private getLastNDaysData(days: number): { date: string; weight: number }[] {
		const today = new Date();
		const result: { date: string; weight: number }[] = [];

		for (let i = days - 1; i >= 0; i--) {
			const date = new Date(today);
			date.setDate(today.getDate() - i);
			const dateStr = date.toISOString().split("T")[0];

			const entry = this.entries.find(e => e.date === dateStr);
			if (entry) {
				result.push({ date: dateStr, weight: entry.weight_kg });
			}
		}

		return result;
	}

	private getRollingAveragePoints(
		data: { date: string; weight: number }[],
		minWeight: number,
		maxWeight: number,
		padding: { top: number; right: number; bottom: number; left: number },
		innerWidth: number,
		innerHeight: number
	): { x: number; y: number }[] {
		const range = maxWeight - minWeight || 1;
		const xStep = innerWidth / (data.length - 1 || 1);
		const points: { x: number; y: number }[] = [];

		data.forEach((entry, i) => {
			const entryDate = new Date(entry.date);
			const sevenDaysAgo = new Date(entryDate);
			sevenDaysAgo.setDate(entryDate.getDate() - 6);

			const relevantEntries = this.entries.filter(e => {
				const d = new Date(e.date);
				return d >= sevenDaysAgo && d <= entryDate;
			});

			if (relevantEntries.length > 0) {
				const avg = relevantEntries.reduce((sum, e) => sum + e.weight_kg, 0) / relevantEntries.length;
				const x = padding.left + i * xStep;
				const y = padding.top + innerHeight - ((avg - minWeight) / range) * innerHeight;
				points.push({ x, y });
			}
		});

		return points;
	}

	private renderInputForm() {
		if (!this.formContainer) return;
		this.formContainer.empty();

		const formSection = this.formContainer.createEl("div", { cls: "input-section" });
		formSection.createEl("h3", { text: "Log Weight" });

		const form = formSection.createEl("div", { cls: "weight-input-form" });

		const row1 = form.createEl("div", { cls: "form-row" });

		const dateGroup = row1.createEl("div", { cls: "input-group" });
		dateGroup.createEl("label", { text: "Date" });
		const dateInput = dateGroup.createEl("input", { 
			type: "date", 
			cls: "date-input"
		}) as HTMLInputElement;
		dateInput.value = new Date().toISOString().split("T")[0];

		const weightGroup = row1.createEl("div", { cls: "input-group" });
		weightGroup.createEl("label", { text: "Weight (kg)" });
		const weightInput = weightGroup.createEl("input", { 
			type: "number", 
			cls: "weight-input",
			placeholder: "e.g., 75.5"
		}) as HTMLInputElement;
		weightInput.step = "0.01";
		const lastWeight = this.getCurrentWeight();
		if (lastWeight !== null) {
			weightInput.value = lastWeight.toFixed(2);
		}

		const row2 = form.createEl("div", { cls: "form-row" });

		const timeGroup = row2.createEl("div", { cls: "input-group" });
		timeGroup.createEl("label", { text: "Time" });
		const timeSelect = timeGroup.createEl("select", { cls: "time-select" }) as HTMLSelectElement;
		timeSelect.createEl("option", { value: "protocol", text: "Protocol (morning)" });
		timeSelect.createEl("option", { value: "custom", text: "Custom time" });
		
		const customTimeInput = timeGroup.createEl("input", { 
			type: "time", 
			cls: "custom-time-input hidden"
		}) as HTMLInputElement;

		timeSelect.addEventListener("change", () => {
			if (timeSelect.value === "custom") {
				customTimeInput.removeClass("hidden");
			} else {
				customTimeInput.addClass("hidden");
			}
		});

		const notesGroup = row2.createEl("div", { cls: "input-group" });
		notesGroup.createEl("label", { text: "Notes (optional)" });
		const notesInput = notesGroup.createEl("input", { 
			type: "text", 
			cls: "notes-input",
			placeholder: "e.g., after workout"
		}) as HTMLInputElement;

		const submitBtn = form.createEl("button", { cls: "submit-btn", text: "Log Weight" });
		submitBtn.addEventListener("click", async () => {
			const weight = parseFloat(weightInput.value);
			if (isNaN(weight) || weight <= 0) {
				new Notice("Please enter a valid weight");
				return;
			}

			const date = dateInput.value;
			if (!date) {
				new Notice("Please select a date");
				return;
			}

			const time = timeSelect.value === "protocol" ? "protocol" : customTimeInput.value;
			if (timeSelect.value === "custom" && !time) {
				new Notice("Please enter a custom time");
				return;
			}

			await this.addWeight(date, weight, time, notesInput.value);
			
			dateInput.value = new Date().toISOString().split("T")[0];
			weightInput.value = this.getCurrentWeight()?.toFixed(2) || "";
			notesInput.value = "";
			timeSelect.value = "protocol";
			customTimeInput.addClass("hidden");
			customTimeInput.value = "";

			new Notice(`Logged weight: ${weight} kg`);
		});
	}

	private getCurrentWeight(): number | null {
		if (this.entries.length === 0) return null;
		return this.entries[this.entries.length - 1].weight_kg;
	}

	private get7DayAverage(): number | null {
		if (this.entries.length === 0) return null;

		const today = new Date();
		const sevenDaysAgo = new Date(today);
		sevenDaysAgo.setDate(today.getDate() - 7);

		const recentEntries = this.entries.filter(entry => {
			const entryDate = new Date(entry.date);
			return entryDate >= sevenDaysAgo && entryDate <= today;
		});

		if (recentEntries.length === 0) return null;

		const sum = recentEntries.reduce((acc, entry) => acc + entry.weight_kg, 0);
		return sum / recentEntries.length;
	}

	private async addWeight(date: string, weight: number, time: string, notes: string) {
		const newEntry: WeightEntry = {
			date: date,
			weight_kg: weight,
			time: time,
			notes: notes
		};

		const existingIndex = this.entries.findIndex(e => e.date === date);
		if (existingIndex >= 0) {
			this.entries[existingIndex] = newEntry;
		} else {
			this.entries.push(newEntry);
			this.entries.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
		}

		await this.saveEntries();
		this.renderStats();
		this.renderChart();
		this.renderTable();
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
		this.renderStats();
		this.renderChart();
		this.renderTable();
		this.renderInputForm();
		new Notice("Weight data refreshed");
	}

	destroy() {
		if (this.widgetEl) {
			this.widgetEl.remove();
		}
	}
}

class WeightEntryModal extends Modal {
	private entry: WeightEntry;
	private widget: WeightTrackerWidget;
	private isEditMode: boolean = false;
	private contentEl_: HTMLElement;

	constructor(app: any, entry: WeightEntry, widget: WeightTrackerWidget) {
		super(app);
		this.entry = { ...entry };
		this.widget = widget;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("weight-entry-modal");
		this.contentEl_ = contentEl;
		this.renderViewMode();
	}

	private renderViewMode() {
		this.contentEl_.empty();
		this.isEditMode = false;

		const date = new Date(this.entry.date);
		const formattedDate = date.toLocaleDateString("en-GB", {
			weekday: "long",
			day: "numeric",
			month: "long",
			year: "numeric"
		});

		this.contentEl_.createEl("h2", { text: formattedDate });

		const details = this.contentEl_.createEl("div", { cls: "entry-details" });

		const weightRow = details.createEl("div", { cls: "detail-row" });
		weightRow.createEl("span", { cls: "detail-label", text: "Weight" });
		weightRow.createEl("span", { cls: "detail-value weight-value", text: `${this.entry.weight_kg.toFixed(2)} kg` });

		const timeRow = details.createEl("div", { cls: "detail-row" });
		timeRow.createEl("span", { cls: "detail-label", text: "Time" });
		timeRow.createEl("span", { 
			cls: "detail-value", 
			text: this.entry.time === "protocol" ? "Protocol (morning)" : this.entry.time 
		});

		if (this.entry.notes) {
			const notesRow = details.createEl("div", { cls: "detail-row" });
			notesRow.createEl("span", { cls: "detail-label", text: "Notes" });
			notesRow.createEl("span", { cls: "detail-value", text: this.entry.notes });
		}

		const actions = this.contentEl_.createEl("div", { cls: "modal-actions" });
		
		const editBtn = actions.createEl("button", { cls: "mod-cta", text: "Edit" });
		editBtn.addEventListener("click", () => this.renderEditMode());

		const deleteBtn = actions.createEl("button", { cls: "mod-warning", text: "Delete" });
		deleteBtn.addEventListener("click", async () => {
			if (confirm(`Delete weight entry for ${this.entry.date}?`)) {
				await this.widget.deleteEntry(this.entry.date);
				this.close();
				new Notice("Entry deleted");
			}
		});
	}

	private renderEditMode() {
		this.contentEl_.empty();
		this.isEditMode = true;

		this.contentEl_.createEl("h2", { text: "Edit Entry" });

		const form = this.contentEl_.createEl("div", { cls: "weight-input-form modal-form" });

		const row1 = form.createEl("div", { cls: "form-row" });

		const dateGroup = row1.createEl("div", { cls: "input-group" });
		dateGroup.createEl("label", { text: "Date" });
		const dateInput = dateGroup.createEl("input", { 
			type: "date", 
			cls: "date-input"
		}) as HTMLInputElement;
		dateInput.value = this.entry.date;
		dateInput.disabled = true;

		const weightGroup = row1.createEl("div", { cls: "input-group" });
		weightGroup.createEl("label", { text: "Weight (kg)" });
		const weightInput = weightGroup.createEl("input", { 
			type: "number", 
			cls: "weight-input"
		}) as HTMLInputElement;
		weightInput.step = "0.01";
		weightInput.value = this.entry.weight_kg.toFixed(2);

		const row2 = form.createEl("div", { cls: "form-row" });

		const timeGroup = row2.createEl("div", { cls: "input-group" });
		timeGroup.createEl("label", { text: "Time" });
		const timeSelect = timeGroup.createEl("select", { cls: "time-select" }) as HTMLSelectElement;
		timeSelect.createEl("option", { value: "protocol", text: "Protocol (morning)" });
		timeSelect.createEl("option", { value: "custom", text: "Custom time" });
		
		const customTimeInput = timeGroup.createEl("input", { 
			type: "time", 
			cls: "custom-time-input"
		}) as HTMLInputElement;

		if (this.entry.time === "protocol") {
			timeSelect.value = "protocol";
			customTimeInput.addClass("hidden");
		} else {
			timeSelect.value = "custom";
			customTimeInput.value = this.entry.time;
		}

		timeSelect.addEventListener("change", () => {
			if (timeSelect.value === "custom") {
				customTimeInput.removeClass("hidden");
			} else {
				customTimeInput.addClass("hidden");
			}
		});

		const notesGroup = row2.createEl("div", { cls: "input-group" });
		notesGroup.createEl("label", { text: "Notes (optional)" });
		const notesInput = notesGroup.createEl("input", { 
			type: "text", 
			cls: "notes-input"
		}) as HTMLInputElement;
		notesInput.value = this.entry.notes;

		const actions = this.contentEl_.createEl("div", { cls: "modal-actions" });

		const saveBtn = actions.createEl("button", { cls: "mod-cta", text: "Save" });
		saveBtn.addEventListener("click", async () => {
			const weight = parseFloat(weightInput.value);
			if (isNaN(weight) || weight <= 0) {
				new Notice("Please enter a valid weight");
				return;
			}

			const time = timeSelect.value === "protocol" ? "protocol" : customTimeInput.value;
			if (timeSelect.value === "custom" && !time) {
				new Notice("Please enter a custom time");
				return;
			}

			this.entry.weight_kg = weight;
			this.entry.time = time;
			this.entry.notes = notesInput.value;

			await this.widget.updateEntry(this.entry);
			this.close();
			new Notice("Entry updated");
		});

		const cancelBtn = actions.createEl("button", { text: "Cancel" });
		cancelBtn.addEventListener("click", () => this.renderViewMode());
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}
