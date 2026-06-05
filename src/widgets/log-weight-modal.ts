import { Modal, Notice } from "obsidian";
import type { WeightEntry } from "@diet-tracker/core";

export interface LogWeightModalOptions {
	date: string;
	defaultWeightKg: number | null;
	onSave: (entry: WeightEntry) => Promise<void>;
}

function getLocalTimeString(date = new Date()): string {
	return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function formatLogDate(dateStr: string): string {
	return new Date(dateStr).toLocaleDateString("en-GB", {
		weekday: "long",
		day: "numeric",
		month: "long",
		year: "numeric"
	});
}

export class LogWeightModal extends Modal {
	private options: LogWeightModalOptions;

	constructor(app: any, options: LogWeightModalOptions) {
		super(app);
		this.options = options;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("log-weight-modal");

		contentEl.createEl("h2", { text: "Log weight" });
		contentEl.createEl("p", {
			cls: "log-weight-date",
			text: formatLogDate(this.options.date)
		});

		const form = contentEl.createEl("div", { cls: "log-weight-form" });

		const weightGroup = form.createEl("div", { cls: "input-group" });
		weightGroup.createEl("label", { text: "Weight (kg)" });
		const weightInput = weightGroup.createEl("input", {
			type: "number",
			cls: "weight-input",
			attr: { step: "0.01", min: "0", placeholder: "e.g. 75.5" }
		}) as HTMLInputElement;
		if (this.options.defaultWeightKg !== null) {
			weightInput.value = this.options.defaultWeightKg.toFixed(2);
		}

		const protocolGroup = form.createEl("div", { cls: "input-group protocol-group" });
		const protocolLabel = protocolGroup.createEl("label", { cls: "protocol-toggle" });
		const protocolCheckbox = protocolLabel.createEl("input", { type: "checkbox" }) as HTMLInputElement;
		protocolCheckbox.checked = true;
		protocolLabel.createSpan({ text: " Protocol (morning weigh-in)" });

		const timeGroup = form.createEl("div", { cls: "input-group time-group hidden" });
		timeGroup.createEl("label", { text: "Time" });
		const timeInput = timeGroup.createEl("input", {
			type: "time",
			cls: "time-input"
		}) as HTMLInputElement;
		timeInput.value = getLocalTimeString();

		protocolCheckbox.addEventListener("change", () => {
			if (protocolCheckbox.checked) {
				timeGroup.addClass("hidden");
			} else {
				timeGroup.removeClass("hidden");
				if (!timeInput.value) {
					timeInput.value = getLocalTimeString();
				}
			}
		});

		const notesGroup = form.createEl("div", { cls: "input-group" });
		notesGroup.createEl("label", { text: "Notes (optional)" });
		const notesInput = notesGroup.createEl("input", {
			type: "text",
			cls: "notes-input",
			attr: { placeholder: "Sleep quality, mood, feeling…" }
		}) as HTMLInputElement;

		const actions = contentEl.createEl("div", { cls: "modal-actions" });
		const cancelBtn = actions.createEl("button", { text: "Cancel" });
		cancelBtn.addEventListener("click", () => this.close());

		const saveBtn = actions.createEl("button", {
			cls: "mod-cta",
			text: "Log weight"
		});

		const submit = async () => {
			const weight = parseFloat(weightInput.value);
			if (isNaN(weight) || weight <= 0) {
				new Notice("Please enter a valid weight");
				return;
			}

			let time = "protocol";
			if (!protocolCheckbox.checked) {
				time = timeInput.value || getLocalTimeString();
				if (!time) {
					new Notice("Please enter a time");
					return;
				}
			}

			await this.options.onSave({
				date: this.options.date,
				weight_kg: weight,
				time,
				notes: notesInput.value.trim()
			});
			this.close();
		};

		saveBtn.addEventListener("click", () => void submit());
		weightInput.addEventListener("keydown", (e) => {
			if (e.key === "Enter") {
				e.preventDefault();
				void submit();
			}
		});
		weightInput.focus();
	}

	onClose() {
		this.contentEl.empty();
	}
}
