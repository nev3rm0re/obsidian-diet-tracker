import type { WorkspaceLeaf } from "obsidian";
import { Platform } from "obsidian";
import type DietTrackerPlugin from "../../main";
import { renderDietTrackerNav } from "../diet-tracker-nav";

export interface DietViewShellOptions {
	/** Optional modifier class on the root container (widget-specific CSS hooks). */
	viewClass?: string;
	/** Page title; omit when the widget renders its own heading (Today). */
	title?: string;
	/** Content area fills remaining height below the title (tables, template browser). */
	fillHeight?: boolean;
}

export interface DietViewShell {
	contentEl: HTMLElement;
	headerEl: HTMLElement | null;
}

/**
 * Shared layout: nav full width at top, padded main region below for title + widget.
 */
export function mountDietTrackerViewShell(
	container: HTMLElement,
	plugin: DietTrackerPlugin,
	activeViewType: string,
	leaf: WorkspaceLeaf | undefined,
	options: DietViewShellOptions = {}
): DietViewShell {
	container.empty();
	container.removeClass("diet-tracker-view", "diet-tracker-page");
	container.addClass("diet-tracker-view");
	if (Platform.isMobile) {
		container.addClass("is-mobile");
	}
	if (options.viewClass) {
		container.addClass(options.viewClass);
	}

	renderDietTrackerNav(container, plugin, activeViewType, leaf);

	const main = container.createEl("div", {
		cls: `diet-tracker-view-main${
			options.fillHeight ? " diet-tracker-view-main--fill" : ""
		}`,
	});

	let headerEl: HTMLElement | null = null;
	if (options.title) {
		headerEl = main.createEl("header", { cls: "diet-tracker-view-header" });
		headerEl.createEl("h1", { text: options.title });
	}

	const contentEl = main.createEl("div", {
		cls: `diet-tracker-view-content${
			options.fillHeight ? " diet-tracker-view-content--fill" : ""
		}`,
	});

	return { contentEl, headerEl };
}
