import { describe, expect, test } from "bun:test";
import {
	MAX_TOKENS_PER_ROW_FIELD,
	MAX_USD_PER_ROW,
	publishSchema,
} from "./schema";

const row = {
	day: "2026-12-22",
	provider: "claude",
	model: "claude-opus-5-6",
	uncachedInput: 10,
	cachedInput: 20,
	cacheWrite5m: 0,
	cacheWrite1h: 0,
	output: 565_000_000,
	reasoningOutput: 0,
	usdEstimate: 11_300,
	approximate: false,
	sessions: 5,
};
const payload = {
	hostId: "mac",
	days: [
		row,
		{ ...row, day: "2026-12-21", usdEstimate: MAX_USD_PER_ROW },
		{ ...row, model: "other", usdEstimate: 1 },
	],
	factoryDays: [
		{ day: row.day, sessions: 5, parallelSessions: 2, agentPrsMerged: 1 },
	],
};

describe("leaderboard publish", () => {
	test.each([
		1, 2,
	])("caps only over-limit costs in payload v%i", (payloadVersion) => {
		const input = { ...payload, payloadVersion };
		expect(publishSchema.parse(input)).toEqual({
			...input,
			days: [
				{ ...row, usdEstimate: MAX_USD_PER_ROW, approximate: true },
				...payload.days.slice(1),
			],
		});
	});

	test.each([
		-1,
		NaN,
		Infinity,
	])("rejects invalid costs (%s)", (usdEstimate) => {
		expect(
			publishSchema.safeParse({
				...payload,
				payloadVersion: 2,
				days: [{ ...row, usdEstimate }],
			}).success,
		).toBe(false);
	});

	test("keeps token bounds on capped rows", () => {
		expect(
			publishSchema.safeParse({
				...payload,
				payloadVersion: 2,
				days: [{ ...row, output: MAX_TOKENS_PER_ROW_FIELD + 1 }],
			}).success,
		).toBe(false);
	});
});
