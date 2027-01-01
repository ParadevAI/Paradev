import { describe, expect, test } from "bun:test";
import { cacheSavingsUsd, costUsd, matchModelRate } from "./pricing";

describe("matchModelRate", () => {
	test("matches vendor-qualified ids from multi-model harnesses", () => {
		const rate = matchModelRate("opencode", "anthropic/claude-sonnet-5");
		expect(rate.approximate).toBe(false);
		expect(rate.inputPerM).toBe(2);
		expect(rate.outputPerM).toBe(10);
	});

	test("prices Muse Spark at the standard tier unless the id is a contributor variant", () => {
		expect(matchModelRate("muse", "muse-spark-1.2")).toMatchObject({
			inputPerM: 1.25,
			outputPerM: 4.25,
			cacheReadPerM: 0.15,
			approximate: false,
		});
		expect(matchModelRate("muse", "muse-spark-1.2-contributor")).toMatchObject({
			inputPerM: 0.1,
			outputPerM: 0.2,
			approximate: false,
		});
	});

	test("unknown models fall back to the cheapest rate, marked approximate", () => {
		const rate = matchModelRate("fx", "zai/glm-5.2");
		expect(rate.approximate).toBe(true);
	});

	test("plain ids still match their agent table", () => {
		const rate = matchModelRate("grok", "grok-4.6");
		expect(rate.approximate).toBe(false);
		expect(rate.inputPerM).toBe(2);
	});

	test("Grok 4.7 uses its own input, cache and output rates at 200k tokens", () => {
		expect(matchModelRate("grok", "grok-4.7", 199_999)).toMatchObject({
			inputPerM: 2,
			cacheReadPerM: 0.5,
			outputPerM: 6,
		});
		expect(matchModelRate("grok", "grok-4.7", 200_000)).toMatchObject({
			inputPerM: 4,
			cacheReadPerM: 1,
			outputPerM: 12,
		});
	});

	test("Grok 5 Beta doubles its rates starting at 256k input tokens", () => {
		const standard = matchModelRate("grok", "grok-5-beta", 255_999);
		const long = matchModelRate("grok", "grok-5-beta", 256_000);
		expect(standard).toMatchObject({
			inputPerM: 1,
			cacheReadPerM: 0.1,
			outputPerM: 3,
			approximate: false,
		});
		expect(long).toMatchObject({
			inputPerM: 2,
			cacheReadPerM: 0.2,
			outputPerM: 6,
			approximate: false,
		});
		const cached = {
			uncachedInput: 0,
			cachedInput: 100_000,
			cacheWrite5m: 0,
			cacheWrite1h: 0,
			output: 0,
		};
		expect(costUsd(standard, cached)).toBeCloseTo(0.01, 6);
		expect(costUsd(long, cached)).toBeCloseTo(0.02, 6);
	});

	test("prices GPT-6 models for codex and vendor-qualified harness ids", () => {
		expect(matchModelRate("codex", "gpt-6-astra")).toMatchObject({
			inputPerM: 10,
			outputPerM: 50,
			approximate: false,
		});
		expect(matchModelRate("omp", "openai-codex/gpt-6-astra")).toMatchObject({
			inputPerM: 10,
			outputPerM: 50,
			approximate: false,
		});
		expect(matchModelRate("codex", "gpt-6-sol")).toMatchObject({
			inputPerM: 2,
			outputPerM: 10,
			approximate: false,
		});
		expect(matchModelRate("omp", "openai-codex/gpt-6-luna")).toMatchObject({
			inputPerM: 0.1,
			outputPerM: 0.5,
			approximate: false,
		});
	});

	test("prices GPT-6.3 Astra, GPT-6.2 Astra and Sol, with long-context rates above 272k", () => {
		for (const model of ["gpt-6.3-astra", "gpt-6.2-astra"]) {
			expect(matchModelRate("codex", model)).toMatchObject({
				inputPerM: 8,
				outputPerM: 40,
				cacheReadPerM: 0.4,
				approximate: false,
			});
			expect(matchModelRate("codex", model, 272_001)).toMatchObject({
				inputPerM: 16,
				outputPerM: 60,
				cacheReadPerM: 0.8,
			});
		}
		expect(matchModelRate("codex", "gpt-6.2-sol")).toMatchObject({
			inputPerM: 2,
			outputPerM: 10,
			cacheReadPerM: 0.1,
			approximate: false,
		});
		expect(matchModelRate("codex", "gpt-6.2-sol", 272_001)).toMatchObject({
			inputPerM: 4,
			outputPerM: 15,
			cacheReadPerM: 0.2,
		});
	});

	test("prices GPT-6.1 Terra at its own rate, not the cheapest fallback", () => {
		expect(matchModelRate("codex", "gpt-6.1-terra")).toMatchObject({
			inputPerM: 1,
			outputPerM: 5,
			cacheReadPerM: 0.05,
			approximate: false,
		});
	});

	test("prices GPT-6.1 Sol including cached input and vendor-qualified ids", () => {
		const rate = matchModelRate("codex", "gpt-6.1-sol");
		expect(rate).toMatchObject({
			inputPerM: 2,
			outputPerM: 10,
			cacheReadPerM: 0.1,
			approximate: false,
		});
		for (const model of ["openai/gpt-6.1-sol", "openai-codex/gpt-6.1-sol"]) {
			expect(matchModelRate("omp", model)).toEqual(rate);
		}
		const tokens = {
			uncachedInput: 1_000_000,
			cachedInput: 1_000_000,
			cacheWrite5m: 1_000_000,
			cacheWrite1h: 0,
			output: 1_000_000,
		};
		expect(costUsd(rate, tokens)).toBeCloseTo(14.6);
		expect(cacheSavingsUsd(rate, tokens)).toBeCloseTo(1.9);
	});

	test("uses GPT-6.1 Sol long-context rates only above 272k prompt tokens", () => {
		for (const promptTokens of [200_001, 272_000]) {
			expect(
				matchModelRate("codex", "gpt-6.1-sol", promptTokens),
			).toMatchObject({
				inputPerM: 2,
				outputPerM: 10,
				cacheReadPerM: 0.1,
			});
		}
		const rate = matchModelRate("codex", "gpt-6.1-sol", 272_001);
		expect(rate).toMatchObject({
			inputPerM: 4,
			outputPerM: 15,
			cacheReadPerM: 0.2,
			approximate: false,
		});
		expect(matchModelRate("omp", "openai-codex/gpt-6.1-sol", 272_001)).toEqual(
			rate,
		);
		expect(
			costUsd(rate, {
				uncachedInput: 1_000_000,
				cachedInput: 1_000_000,
				cacheWrite5m: 1_000_000,
				cacheWrite1h: 0,
				output: 1_000_000,
			}),
		).toBeCloseTo(24.2);
	});

	test("prices Fable 5.2 and Mythos 5.2 at their own rates, not Fable 5.1's", () => {
		for (const model of ["claude-fable-5-2", "claude-mythos-5-2"]) {
			expect(matchModelRate("claude", model)).toMatchObject({
				inputPerM: 8,
				outputPerM: 40,
				cacheReadPerM: 0.2,
				approximate: false,
			});
		}
	});

	test("prices Fable 5.1 and Mythos 5.1 cache reads at their own rate, not the usual 0.1x", () => {
		const fable51 = matchModelRate("claude", "claude-fable-5-1");
		const fable5 = matchModelRate("claude", "claude-fable-5");
		expect(fable51).toMatchObject({
			inputPerM: 10,
			outputPerM: 50,
			cacheReadPerM: 0.25,
			approximate: false,
		});
		expect(matchModelRate("claude", "claude-mythos-5-1")).toMatchObject({
			cacheReadPerM: 0.25,
			approximate: false,
		});
		expect(matchModelRate("omp", "anthropic/claude-fable-5-1")).toMatchObject({
			cacheReadPerM: 0.25,
			approximate: false,
		});
		const cachedMillion = {
			uncachedInput: 0,
			cachedInput: 1_000_000,
			cacheWrite5m: 0,
			cacheWrite1h: 0,
			output: 0,
		};
		expect(costUsd(fable51, cachedMillion)).toBeCloseTo(0.25);
		expect(costUsd(fable5, cachedMillion)).toBeCloseTo(1);
		expect(
			costUsd(matchModelRate("claude", "claude-mythos-5"), cachedMillion),
		).toBeCloseTo(1);
		expect(cacheSavingsUsd(fable51, cachedMillion)).toBeCloseTo(9.75);
		expect(cacheSavingsUsd(fable5, cachedMillion)).toBeCloseTo(9);
	});

	test("prices Opus 5.5 including its reduced cache-read rate", () => {
		const rate = matchModelRate("claude", "claude-opus-5-5");
		expect(rate).toMatchObject({
			inputPerM: 4,
			outputPerM: 20,
			cacheReadPerM: 0.2,
			approximate: false,
		});
		expect(matchModelRate("omp", "anthropic/claude-opus-5-5")).toMatchObject(
			rate,
		);
		expect(
			costUsd(rate, {
				uncachedInput: 1_000_000,
				cachedInput: 1_000_000,
				cacheWrite5m: 1_000_000,
				cacheWrite1h: 1_000_000,
				output: 1_000_000,
			}),
		).toBeCloseTo(37.2);
	});

	test("prices Opus 5.6 at its own rate, not Opus 5's", () => {
		const rate = matchModelRate("claude", "claude-opus-5-6");
		expect(rate).toMatchObject({
			inputPerM: 4,
			outputPerM: 20,
			cacheReadPerM: 0.2,
			approximate: false,
		});
		expect(
			matchModelRate("opencode", "anthropic/claude-opus-5-6"),
		).toMatchObject(rate);
	});

	test.each([
		"claude-sonnet-5-6",
		"claude-sonnet-5-5",
	])("prices %s with its reduced cache-read rate", (model) => {
		expect(matchModelRate("claude", model)).toMatchObject({
			inputPerM: 2,
			outputPerM: 10,
			cacheReadPerM: 0.1,
			approximate: false,
		});
	});

	test("uses Gemini Pro long-context tiers above 200k prompt tokens", () => {
		expect(matchModelRate("agy", "gemini-3.1-pro", 200_000)).toMatchObject({
			inputPerM: 2,
			outputPerM: 12,
		});
		expect(matchModelRate("agy", "gemini-3.1-pro", 200_001)).toMatchObject({
			inputPerM: 4,
			outputPerM: 18,
		});
		expect(matchModelRate("agy", "gemini-2.5-pro", 200_001)).toMatchObject({
			inputPerM: 2.5,
			outputPerM: 15,
		});
	});

	test("prices agy rows without a model id as Gemini Pro, marked approximate", () => {
		expect(matchModelRate("agy", "antigravity")).toMatchObject({
			inputPerM: 2,
			outputPerM: 12,
			approximate: true,
		});
	});
});
