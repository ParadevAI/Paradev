import { describe, expect, test } from "bun:test";
import {
	buildModelTrends,
	modelFamily,
	TREND_WEEKS,
	type TrendCell,
	trendRange,
	trendWeeks,
} from "./model-trends";

describe("modelFamily", () => {
	test("merges vendor prefixes, dated snapshots and context variants", () => {
		expect(modelFamily("azure_ai/claude-opus-5-5")).toBe("claude-opus-5-5");
		expect(modelFamily("claude-haiku-4-5-20251001")).toBe("claude-haiku-4-5");
		expect(modelFamily("gpt-6.1-sol-2026-10-02")).toBe("gpt-6.1-sol");
		expect(modelFamily("claude-opus-5-5[1m]")).toBe("claude-opus-5-5");
		expect(modelFamily("OpenRouter/Anthropic/Claude-Fable-5-2")).toBe(
			"claude-fable-5-2",
		);
	});

	test("keeps distinct versions apart", () => {
		expect(modelFamily("claude-opus-5")).toBe("claude-opus-5");
		expect(modelFamily("gpt-5.6-sol")).toBe("gpt-5.6-sol");
	});
});

describe("trendWeeks", () => {
	test("ends at the last complete Monday-to-Sunday week", () => {
		const weeks = trendWeeks(new Date("2026-12-04T12:00:00.000Z"));
		expect(weeks).toHaveLength(TREND_WEEKS);
		expect(weeks.at(-1)).toBe("2026-11-23");
		expect(weeks[0]).toBe("2026-06-01");
		expect(trendRange(weeks)).toEqual({ from: "2026-06-01", to: "2026-11-29" });
	});

	test("a Monday does not count its own week yet", () => {
		expect(trendWeeks(new Date("2026-11-30T00:00:00.000Z")).at(-1)).toBe(
			"2026-11-23",
		);
	});
});

const W1 = "2026-11-16";
const W2 = "2026-11-23";

function cell(
	week: string,
	model: string,
	tokens: number,
	developers: number,
): TrendCell {
	return { week, model, tokens, developers };
}

describe("buildModelTrends", () => {
	const totals = [
		{ week: W1, tokens: 1_000, developers: 100 },
		{ week: W2, tokens: 2_000, developers: 100 },
	];

	test("reports each model's share of the week, and the rest as other", () => {
		const trends = buildModelTrends({
			weeks: [W1, W2],
			cells: [
				cell(W1, "claude-opus-5-5", 600, 60),
				cell(W1, "gpt-6.1-sol", 300, 30),
				cell(W2, "claude-opus-5-5", 1_000, 50),
				cell(W2, "claude-fable-5-2", 800, 40),
			],
			totals,
			limit: 2,
		});
		expect(trends.tokens.series).toEqual([
			{ model: "claude-opus-5-5", values: [0.6, 0.5] },
			{ model: "claude-fable-5-2", values: [0, 0.4] },
		]);
		expect(trends.tokens.other).toEqual([0.4, 0.1]);
		expect(trends.developers.series.map((series) => series.model)).toEqual([
			"claude-opus-5-5",
			"claude-fable-5-2",
		]);
		expect(trends.developers.series[0]?.values).toEqual([0.6, 0.5]);
	});

	test("a model with too few developers in a week is never shown on its own", () => {
		const trends = buildModelTrends({
			weeks: [W1, W2],
			cells: [
				cell(W1, "claude-opus-5-5", 500, 50),
				cell(W1, "solo-model", 400, 1),
				cell(W2, "claude-opus-5-5", 1_000, 50),
				cell(W2, "solo-model", 900, 5),
			],
			totals,
			minDevelopers: 5,
		});
		const solo = trends.tokens.series.find(
			(series) => series.model === "solo-model",
		);
		expect(solo?.values).toEqual([0, 0.45]);
		expect(trends.tokens.other[0]).toBe(0.5);
		expect(
			trends.developers.series.find((series) => series.model === "solo-model")
				?.values,
		).toEqual([null, 0.05]);
	});

	test("a week with too few developers shows nothing", () => {
		const trends = buildModelTrends({
			weeks: [W1, W2],
			cells: [
				cell(W1, "claude-opus-5-5", 10, 3),
				cell(W2, "claude-opus-5-5", 2_000, 100),
			],
			totals: [
				{ week: W1, tokens: 10, developers: 3 },
				{ week: W2, tokens: 2_000, developers: 100 },
			],
		});
		expect(trends.tokens.series[0]?.values).toEqual([null, 1]);
		expect(trends.tokens.other).toEqual([null, 0]);
	});

	test("a model that took off recently outranks one that was small for long", () => {
		const weeks = Array.from({ length: 26 }, (_, i) => `w${i}`);
		const trends = buildModelTrends({
			weeks,
			cells: weeks.flatMap((week, i) => [
				cell(week, "legacy-model", 30, 6),
				...(i >= 24 ? [cell(week, "new-model", 300, 30)] : []),
			]),
			totals: weeks.map((week) => ({ week, tokens: 1_000, developers: 100 })),
			limit: 1,
		});
		expect(trends.tokens.series.map((series) => series.model)).toEqual([
			"new-model",
		]);
	});

	test("both views show the same models, so each keeps one colour", () => {
		const trends = buildModelTrends({
			weeks: [W1],
			cells: [
				cell(W1, "heavy-model", 800, 10),
				cell(W1, "popular-model", 100, 90),
			],
			totals: [{ week: W1, tokens: 1_000, developers: 100 }],
			limit: 1,
		});
		const models = (series: { model: string }[]) =>
			series.map((entry) => entry.model);
		expect(models(trends.tokens.series)).toEqual(
			models(trends.developers.series),
		);
	});

	test("unknown models only ever count towards other", () => {
		const trends = buildModelTrends({
			weeks: [W1],
			cells: [
				cell(W1, "unknown", 800, 80),
				cell(W1, modelFamily("vendor/"), 100, 10),
				cell(W1, "gpt-6.1-sol", 100, 10),
			],
			totals: [{ week: W1, tokens: 1_000, developers: 100 }],
		});
		expect(trends.tokens.series.map((series) => series.model)).toEqual([
			"gpt-6.1-sol",
		]);
		expect(trends.tokens.other).toEqual([0.9]);
	});
});
