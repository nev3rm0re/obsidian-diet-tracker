import {
	buildKcalDayChartModel,
	kcalToChartPercent,
	type KcalDayChartModel,
	type MacroTarget,
} from "@diet-tracker/core";

export function renderKcalDayChart(
	container: HTMLElement,
	eatenKcal: number,
	plannedKcal: number,
	target: MacroTarget
): KcalDayChartModel {
	const model = buildKcalDayChartModel(eatenKcal, plannedKcal, target);
	container.empty();
	container.addClass("kcal-day-chart");

	const track = container.createEl("div", { cls: "kcal-day-chart-track" });

	if (model.targetMax !== null && model.targetMax > 0) {
		const bandLeft = kcalToChartPercent(model.targetMin, model.scaleMax);
		const bandRight = kcalToChartPercent(model.targetMax, model.scaleMax);
		const band = track.createEl("div", { cls: "kcal-day-chart-target-band" });
		band.style.left = `${bandLeft}%`;
		band.style.width = `${Math.max(0, bandRight - bandLeft)}%`;
	} else if (model.targetMin > 0) {
		const mark = track.createEl("div", { cls: "kcal-day-chart-target-min" });
		mark.style.left = `${kcalToChartPercent(model.targetMin, model.scaleMax)}%`;
	}

	const eatenWidth = kcalToChartPercent(model.eatenKcal, model.scaleMax);
	if (model.eatenKcal > 0) {
		const eaten = track.createEl("div", { cls: "kcal-day-chart-eaten" });
		eaten.style.width = `${eatenWidth}%`;
	}

	if (model.plannedKcal > 0) {
		const planned = track.createEl("div", { cls: "kcal-day-chart-planned" });
		planned.style.left = `${eatenWidth}%`;
		planned.style.width = `${kcalToChartPercent(model.plannedKcal, model.scaleMax)}%`;
	}

	const title = [
		`Eaten ${Math.round(model.eatenKcal)} kcal`,
		model.plannedKcal > 0 ? `Planned +${Math.round(model.plannedKcal)} kcal` : "No plan yet",
		model.targetMax !== null
			? `Target ${model.targetMin}–${model.targetMax} kcal`
			: `Target ${model.targetMin}+ kcal`,
	].join(" · ");
	track.setAttribute("title", title);

	return model;
}
