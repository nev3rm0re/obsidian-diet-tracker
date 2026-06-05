import { setIcon } from "obsidian";
import type { WorkspaceLeaf } from "obsidian";
import type DietTrackerPlugin from "../main";

export const VIEW_TYPE_DASHBOARD = "diet-tracker-dashboard";
export const VIEW_TYPE_WEIGHT = "diet-tracker-weight";
export const VIEW_TYPE_WEIGHT_SIDEBAR = "diet-tracker-weight-sidebar";
export const VIEW_TYPE_MEAL_PLANNER = "diet-tracker-meal-planner";
export const VIEW_TYPE_MEAL_TEMPLATES = "diet-tracker-meal-templates";
export const VIEW_TYPE_INGREDIENTS = "diet-tracker-ingredients";
export const VIEW_TYPE_INVENTORY = "diet-tracker-inventory";
export const VIEW_TYPE_SHOPPING = "diet-tracker-shopping";
export const VIEW_TYPE_TARGET_PHASES = "diet-tracker-target-phases-view";

/** Lucide icon for Ingredients section — reuse when adding ingredients elsewhere. */
export const INGREDIENTS_VIEW_ICON = "salad";

export interface DietTrackerNavItem {
	viewType: string;
	label: string;
	icon: string;
}

export const DIET_TRACKER_NAV_ITEMS: DietTrackerNavItem[] = [
	{ viewType: VIEW_TYPE_DASHBOARD, label: "Dashboard", icon: "layout-dashboard" },
	{ viewType: VIEW_TYPE_MEAL_PLANNER, label: "Today", icon: "utensils" },
	{ viewType: VIEW_TYPE_MEAL_TEMPLATES, label: "Templates", icon: "layout-template" },
	{ viewType: VIEW_TYPE_INGREDIENTS, label: "Ingredients", icon: INGREDIENTS_VIEW_ICON },
	{ viewType: VIEW_TYPE_INVENTORY, label: "Inventory", icon: "refrigerator" },
	{ viewType: VIEW_TYPE_SHOPPING, label: "Shopping", icon: "shopping-cart" },
	{ viewType: VIEW_TYPE_TARGET_PHASES, label: "Targets", icon: "target" },
	{ viewType: VIEW_TYPE_WEIGHT, label: "Weight", icon: "scale" }
];

export function renderDietTrackerNav(
	container: HTMLElement,
	plugin: DietTrackerPlugin,
	activeViewType: string,
	leaf?: WorkspaceLeaf
) {
	const nav = container.createEl("nav", { cls: "diet-tracker-nav", attr: { "aria-label": "Diet tracker sections" } });
	const list = nav.createEl("div", { cls: "diet-tracker-nav-list" });

	for (const item of DIET_TRACKER_NAV_ITEMS) {
		const isActive = item.viewType === activeViewType;
		const btn = list.createEl("button", {
			cls: `diet-tracker-nav-item${isActive ? " active" : ""}`,
			attr: isActive
				? { "aria-current": "page", title: item.label }
				: { title: item.label }
		});

		setIcon(btn.createSpan({ cls: "diet-tracker-nav-icon" }), item.icon);
		btn.createSpan({ cls: "diet-tracker-nav-label", text: item.label });

		if (!isActive) {
			btn.addEventListener("click", () => plugin.navigateToView(item.viewType, leaf));
		}
	}
}
