import { MODEL_PALETTE } from "@/app/[lang]/components/ModelBars";
import type { ModelTrends } from "@/app/[lang]/utils/fetchLeaderboard";

export type TrendView = "tokens" | "developers";

export const OTHER_KEY = "other";

export interface TrendSeries {
	key: string;
	/** Null for the Other band. */
	model: string | null;
	color: string;
}

export type TrendRow = { week: number } & Record<string, number | null>;

export interface TrendChartData {
	series: TrendSeries[];
	rows: TrendRow[];
}

function modelColors(trends: ModelTrends): Map<string, string> {
	const colors = new Map<string, string>();
	for (const series of [...trends.tokens.series, ...trends.developers.series]) {
		if (!colors.has(series.model)) {
			colors.set(
				series.model,
				MODEL_PALETTE[colors.size % MODEL_PALETTE.length] as string,
			);
		}
	}
	return colors;
}

export function toChartData(
	trends: ModelTrends,
	view: TrendView,
): TrendChartData {
	const colors = modelColors(trends);
	const source =
		view === "tokens" ? trends.tokens.series : trends.developers.series;
	const series: TrendSeries[] = source.map((entry, index) => ({
		key: `m${index}`,
		model: entry.model,
		color: colors.get(entry.model) as string,
	}));
	if (view === "tokens" && series.length > 0) {
		series.push({
			key: OTHER_KEY,
			model: null,
			color: "var(--muted-foreground)",
		});
	}

	const rows = trends.weeks.map((week, weekIndex) => {
		const row: TrendRow = { week: Date.parse(`${week}T00:00:00.000Z`) };
		source.forEach((entry, index) => {
			row[`m${index}`] = entry.values[weekIndex] ?? null;
		});
		if (view === "tokens") {
			row[OTHER_KEY] = trends.tokens.other[weekIndex] ?? null;
		}
		return row;
	});
	const firstWithData = rows.findIndex((row) =>
		series.some((entry) => (row[entry.key] ?? 0) > 0),
	);

	return {
		series,
		rows: firstWithData === -1 ? [] : rows.slice(firstWithData),
	};
}
