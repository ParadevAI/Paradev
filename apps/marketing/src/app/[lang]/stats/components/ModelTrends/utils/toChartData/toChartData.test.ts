import { describe, expect, test } from "bun:test";
import type { ModelTrends } from "@/app/[lang]/utils/fetchLeaderboard";
import { OTHER_KEY, toChartData } from "./toChartData";

const TRENDS: ModelTrends = {
	weeks: ["2026-11-09", "2026-11-16", "2026-11-23"],
	minDevelopers: 5,
	tokens: {
		series: [
			{ model: "claude-opus-5-5", values: [null, 0.7, 0.5] },
			{ model: "claude-fable-5-2", values: [null, 0, 0.4] },
		],
		other: [null, 0.3, 0.1],
	},
	developers: {
		series: [
			{ model: "claude-fable-5-2", values: [null, null, 0.6] },
			{ model: "gpt-6.1-sol", values: [null, 0.2, 0.3] },
		],
	},
};

describe("toChartData", () => {
	test("the token view stacks the models under an Other band", () => {
		const data = toChartData(TRENDS, "tokens");
		expect(data.series.map((series) => series.model)).toEqual([
			"claude-opus-5-5",
			"claude-fable-5-2",
			null,
		]);
		expect(data.series.at(-1)?.key).toBe(OTHER_KEY);
		expect(data.rows.at(-1)).toEqual({
			week: Date.parse("2026-11-23T00:00:00.000Z"),
			m0: 0.5,
			m1: 0.4,
			other: 0.1,
		});
	});

	test("weeks before the first data are left out", () => {
		expect(toChartData(TRENDS, "tokens").rows).toHaveLength(2);
		expect(toChartData(TRENDS, "developers").rows).toHaveLength(2);
	});

	test("a model keeps its colour when the view changes", () => {
		const tokens = toChartData(TRENDS, "tokens");
		const developers = toChartData(TRENDS, "developers");
		const fable = (data: typeof tokens) =>
			data.series.find((series) => series.model === "claude-fable-5-2")?.color;
		expect(fable(tokens)).toBe(fable(developers));
	});

	test("no data gives no rows", () => {
		const empty: ModelTrends = {
			...TRENDS,
			tokens: { series: [], other: [null, null, null] },
			developers: { series: [] },
		};
		expect(toChartData(empty, "tokens")).toEqual({ series: [], rows: [] });
	});
});
