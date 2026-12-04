import type { DayRange } from "./periods";
import type { ModelTrendSeries, ModelTrends } from "./types";

export const TREND_WEEKS = 26;

export const TREND_TOP_MODELS = 8;

// A public page must not let one developer's usage be read off a single cell.
export const TREND_MIN_DEVELOPERS = 5;

const UNATTRIBUTED_MODELS = new Set(["unknown", "other"]);

// Postgres AREs and JS RegExps read these patterns the same way. The query
// embeds them as literals so GROUP BY matches the selected expression exactly.
export const MODEL_FAMILY_PATTERNS = [
	"^.*/",
	"\\[[^\\]]*\\]$",
	"-([0-9]{8}|[0-9]{4}-[0-9]{2}-[0-9]{2})$",
] as const;

export function modelFamily(model: string): string {
	return MODEL_FAMILY_PATTERNS.reduce(
		(value, pattern) => value.replace(new RegExp(pattern), ""),
		model.toLowerCase(),
	);
}

const DAY_MS = 24 * 60 * 60 * 1000;

function toDayKey(time: number): string {
	return new Date(time).toISOString().slice(0, 10);
}

function mondayOf(now: Date): number {
	const today = Date.UTC(
		now.getUTCFullYear(),
		now.getUTCMonth(),
		now.getUTCDate(),
	);
	return today - ((now.getUTCDay() + 6) % 7) * DAY_MS;
}

/** The last TREND_WEEKS complete Monday-to-Sunday weeks before `now`. */
export function trendWeeks(now: Date = new Date()): string[] {
	const thisMonday = mondayOf(now);
	return Array.from({ length: TREND_WEEKS }, (_, index) =>
		toDayKey(thisMonday - (TREND_WEEKS - index) * 7 * DAY_MS),
	);
}

export function trendRange(weeks: string[]): DayRange {
	const first = weeks[0] as string;
	const last = weeks[weeks.length - 1] as string;
	return {
		from: first,
		to: toDayKey(Date.parse(`${last}T00:00:00.000Z`) + 6 * DAY_MS),
	};
}

export interface TrendCell {
	week: string;
	model: string;
	tokens: number;
	developers: number;
}

export interface TrendWeekTotal {
	week: string;
	tokens: number;
	developers: number;
}

function share(part: number, whole: number): number {
	return Math.round((part / whole) * 10_000) / 10_000;
}

function topModels(
	cells: TrendCell[],
	minDevelopers: number,
	weigh: (cell: TrendCell) => number,
	limit: number,
): string[] {
	const totals = new Map<string, number>();
	for (const cell of cells) {
		if (UNATTRIBUTED_MODELS.has(cell.model)) continue;
		if (cell.developers < minDevelopers) continue;
		totals.set(cell.model, (totals.get(cell.model) ?? 0) + weigh(cell));
	}
	return [...totals.entries()]
		.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
		.slice(0, limit)
		.map(([model]) => model);
}

export function buildModelTrends(input: {
	weeks: string[];
	cells: TrendCell[];
	totals: TrendWeekTotal[];
	minDevelopers?: number;
	limit?: number;
}): ModelTrends {
	const minDevelopers = input.minDevelopers ?? TREND_MIN_DEVELOPERS;
	const limit = input.limit ?? TREND_TOP_MODELS;
	const totals = new Map(input.totals.map((total) => [total.week, total]));
	const cells = new Map(
		input.cells.map((cell) => [`${cell.week}|${cell.model}`, cell]),
	);
	const usable = (week: string) => {
		const total = totals.get(week);
		return total && total.developers >= minDevelopers && total.tokens > 0
			? total
			: null;
	};
	const shown = (week: string, model: string) => {
		const cell = cells.get(`${week}|${model}`);
		return cell && cell.developers >= minDevelopers ? cell : null;
	};

	const tokenModels = topModels(
		input.cells,
		minDevelopers,
		(cell) => cell.tokens,
		limit,
	);
	const tokenSeries: ModelTrendSeries[] = tokenModels.map((model) => ({
		model,
		values: input.weeks.map((week) => {
			const total = usable(week);
			if (!total) return null;
			return share(shown(week, model)?.tokens ?? 0, total.tokens);
		}),
	}));
	const other = input.weeks.map((week, index) => {
		if (!usable(week)) return null;
		const named = tokenSeries.reduce(
			(sum, series) => sum + (series.values[index] ?? 0),
			0,
		);
		return Math.max(0, Math.round((1 - named) * 10_000) / 10_000);
	});

	const developerModels = topModels(
		input.cells,
		minDevelopers,
		(cell) => cell.developers,
		limit,
	);
	const developerSeries: ModelTrendSeries[] = developerModels.map((model) => ({
		model,
		values: input.weeks.map((week) => {
			const total = usable(week);
			const cell = shown(week, model);
			return total && cell ? share(cell.developers, total.developers) : null;
		}),
	}));

	return {
		weeks: input.weeks,
		minDevelopers,
		tokens: { series: tokenSeries, other },
		developers: { series: developerSeries },
	};
}
