import type { WeightEntry } from "@diet-tracker/core";

export interface WeightChartPoint {
	date: string;
	weight: number | null;
}

export function getLastNDaysTimeline(
	entries: WeightEntry[],
	days: number,
	endDateStr?: string
): WeightChartPoint[] {
	const end = endDateStr ? new Date(endDateStr) : new Date();
	const result: WeightChartPoint[] = [];

	for (let i = days - 1; i >= 0; i--) {
		const date = new Date(end);
		date.setDate(end.getDate() - i);
		const dateStr = date.toISOString().split("T")[0];
		const entry = entries.find(e => e.date === dateStr);
		result.push({ date: dateStr, weight: entry?.weight_kg ?? null });
	}

	return result;
}

function getRollingAverageForDate(entries: WeightEntry[], dateStr: string, windowDays: number): number | null {
	const entryDate = new Date(dateStr);
	const windowStart = new Date(dateStr);
	windowStart.setDate(entryDate.getDate() - (windowDays - 1));

	const relevant = entries.filter(entry => {
		const d = new Date(entry.date);
		return d >= windowStart && d <= entryDate;
	});

	if (relevant.length === 0) return null;
	return relevant.reduce((sum, entry) => sum + entry.weight_kg, 0) / relevant.length;
}

function getRollingAveragePoints(
	entries: WeightEntry[],
	timeline: WeightChartPoint[],
	windowDays: number,
	minWeight: number,
	maxWeight: number,
	padding: { top: number; right: number; bottom: number; left: number },
	innerWidth: number,
	innerHeight: number
): { x: number; y: number }[] {
	const range = maxWeight - minWeight || 1;
	const xStep = innerWidth / (timeline.length - 1 || 1);
	const points: { x: number; y: number }[] = [];

	for (const [i, point] of timeline.entries()) {
		const avg = getRollingAverageForDate(entries, point.date, windowDays);
		if (avg === null) continue;
		points.push({
			x: padding.left + i * xStep,
			y: padding.top + innerHeight - ((avg - minWeight) / range) * innerHeight
		});
	}

	return points;
}

function appendPath(svg: SVGSVGElement, points: { x: number; y: number }[], className: string) {
	if (points.length < 2) return;
	const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
	path.setAttribute("d", points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" "));
	path.setAttribute("class", className);
	svg.appendChild(path);
}

export function renderWeightSparkline(
	container: HTMLElement,
	entries: WeightEntry[],
	days = 14,
	endDateStr?: string
): void {
	container.empty();

	const timeline = getLastNDaysTimeline(entries, days, endDateStr);
	const weights = timeline.map(p => p.weight).filter((w): w is number => w !== null);
	if (weights.length === 0) return;

	const rollingValues: number[] = [];
	for (const point of timeline) {
		for (const windowDays of [7, 14]) {
			const avg = getRollingAverageForDate(entries, point.date, windowDays);
			if (avg !== null) rollingValues.push(avg);
		}
	}

	const allValues = [...weights, ...rollingValues];
	const minWeight = Math.floor(Math.min(...allValues));
	const maxWeight = Math.ceil(Math.max(...allValues));
	const range = maxWeight - minWeight || 1;

	const chartWidth = 280;
	const chartHeight = 96;
	const padding = { top: 10, right: 8, bottom: 22, left: 34 };
	const innerWidth = chartWidth - padding.left - padding.right;
	const innerHeight = chartHeight - padding.top - padding.bottom;

	const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
	svg.setAttribute("viewBox", `0 0 ${chartWidth} ${chartHeight}`);
	svg.setAttribute("class", "weight-chart weight-chart-mini");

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
		label.setAttribute("x", String(padding.left - 4));
		label.setAttribute("y", String(y + 3));
		label.setAttribute("class", "axis-label");
		label.setAttribute("text-anchor", "end");
		label.textContent = String(Math.round(maxWeight - (range / gridLines) * i));
		gridGroup.appendChild(label);
	}
	svg.appendChild(gridGroup);

	const xStep = innerWidth / (timeline.length - 1 || 1);
	const weightPoints: { x: number; y: number }[] = [];
	for (const [i, point] of timeline.entries()) {
		if (point.weight === null) continue;
		weightPoints.push({
			x: padding.left + i * xStep,
			y: padding.top + innerHeight - ((point.weight - minWeight) / range) * innerHeight
		});
	}

	appendPath(
		svg,
		getRollingAveragePoints(entries, timeline, 14, minWeight, maxWeight, padding, innerWidth, innerHeight),
		"avg-line avg-line-14d"
	);
	appendPath(
		svg,
		getRollingAveragePoints(entries, timeline, 7, minWeight, maxWeight, padding, innerWidth, innerHeight),
		"avg-line avg-line-7d"
	);
	appendPath(svg, weightPoints, "weight-line");

	const labelInterval = timeline.length <= 7 ? 1 : timeline.length <= 14 ? 2 : 3;
	for (const [i, point] of timeline.entries()) {
		if (i % labelInterval !== 0 && i !== timeline.length - 1) continue;
		const x = padding.left + i * xStep;
		const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
		label.setAttribute("x", String(x));
		label.setAttribute("y", String(chartHeight - 6));
		label.setAttribute("class", "x-axis-label");
		label.setAttribute("text-anchor", "middle");
		label.textContent = String(new Date(point.date).getDate());
		svg.appendChild(label);
	}

	container.createEl("div", { cls: "planner-weight-sparkline" }).appendChild(svg);
}
