import { Menu, setIcon } from "obsidian";

export interface DeleteButtonOptions {
	/** Accessible name / default tooltip */
	label: string;
	confirmMessage: string;
	onDelete: () => void | Promise<void>;
	title?: string;
}

/**
 * Destructive icon button: closed trash (trash-2) at rest, open trash on hover.
 * Always prompts with confirm() before onDelete runs.
 */
export function mountDeleteButton(
	parent: HTMLElement,
	options: DeleteButtonOptions
): HTMLButtonElement {
	const btn = parent.createEl("button", {
		cls: "diet-btn-icon diet-btn-icon-danger",
		attr: {
			"aria-label": options.label,
			title: options.title ?? options.label,
			type: "button",
		},
	});
	const iconSpan = btn.createSpan({ cls: "diet-btn-icon-svg" });
	setIcon(iconSpan, "trash-2");

	btn.addEventListener("mouseenter", () => setIcon(iconSpan, "trash"));
	btn.addEventListener("mouseleave", () => setIcon(iconSpan, "trash-2"));

	btn.addEventListener("click", async (e) => {
		e.stopPropagation();
		if (confirm(options.confirmMessage)) {
			await options.onDelete();
		}
	});

	return btn;
}

export interface IconButtonOptions {
	label: string;
	icon: string;
	cls?: string;
	title?: string;
	onClick: (e: MouseEvent) => void;
}

/** Neutral icon-only action (edit, units, etc.). */
export function mountIconButton(parent: HTMLElement, options: IconButtonOptions): HTMLButtonElement {
	const btn = parent.createEl("button", {
		cls: `diet-btn-icon${options.cls ? ` ${options.cls}` : ""}`,
		attr: {
			"aria-label": options.label,
			title: options.title ?? options.label,
			type: "button",
		},
	});
	setIcon(btn.createSpan({ cls: "diet-btn-icon-svg" }), options.icon);
	btn.addEventListener("click", options.onClick);
	return btn;
}

export interface LogButtonOptions {
	/** Accessible name / default tooltip */
	label?: string;
	title?: string;
	disabled?: boolean;
	disabledTitle?: string;
	onClick: (e: MouseEvent) => void;
}

/** Primary log action — fork & knife (utensils) icon. */
export function mountLogButton(parent: HTMLElement, options: LogButtonOptions): HTMLButtonElement {
	const label = options.label ?? "Log meal";
	const btn = parent.createEl("button", {
		cls: "diet-btn-icon diet-btn-icon-primary",
		attr: {
			"aria-label": label,
			title: options.disabled
				? (options.disabledTitle ?? options.title ?? label)
				: (options.title ?? label),
			type: "button",
		},
	});
	if (options.disabled) {
		btn.disabled = true;
	}
	setIcon(btn.createSpan({ cls: "diet-btn-icon-svg" }), "utensils");
	btn.addEventListener("click", options.onClick);
	return btn;
}

export interface OverflowMenuItem {
	label: string;
	icon?: string;
	danger?: boolean;
	disabled?: boolean;
	/** When set, prompts before running onClick (delete-style actions). */
	confirmMessage?: string;
	onClick: () => void | Promise<void>;
}

export interface OverflowMenuOptions {
	/** Accessible name for the trigger */
	label?: string;
	items: OverflowMenuItem[];
}

/** Ellipsis trigger; opens a floating menu at click (works inside tables). */
export function mountOverflowMenu(parent: HTMLElement, options: OverflowMenuOptions): HTMLElement {
	const wrap = parent.createEl("div", { cls: "diet-overflow-menu" });
	const trigger = wrap.createEl("button", {
		cls: "diet-btn-icon diet-overflow-trigger",
		attr: {
			"aria-label": options.label ?? "More actions",
			title: options.label ?? "More actions",
			type: "button",
		},
	});
	setIcon(trigger.createSpan({ cls: "diet-btn-icon-svg" }), "more-horizontal");

	trigger.addEventListener("click", (e) => {
		e.stopPropagation();
		const menu = new Menu();

		for (const item of options.items) {
			menu.addItem(menuItem => {
				menuItem.setTitle(item.label);
				if (item.icon) menuItem.setIcon(item.icon as any);
				if (item.danger) menuItem.setWarning(true);
				if (item.disabled) menuItem.setDisabled(true);
				menuItem.onClick(async () => {
					if (item.disabled) return;
					if (item.confirmMessage && !confirm(item.confirmMessage)) return;
					await item.onClick();
				});
			});
		}

		menu.showAtMouseEvent(e);
	});

	return wrap;
}
