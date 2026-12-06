import { describe, expect, test } from "bun:test";
import {
	API_TIMING_BUCKET_COUNT,
	apiTimingBucketField,
	apiTimingBucketIndex,
	apiTimingHour,
	apiTimingIndexKey,
	apiTimingKey,
	apiTimingPercentiles,
	apiTimingProcedureId,
	parseApiTimingHash,
	sumApiTimingCounters,
} from "./api-timings";

function histogram(counts: Record<string, number>): number[] {
	return parseApiTimingHash(counts).buckets;
}

describe("api timing keys", () => {
	test("names the hour in UTC", () => {
		expect(apiTimingHour(Date.UTC(2026, 11, 6, 14, 59, 59))).toBe(
			"2026-12-06T14",
		);
	});

	test("builds the hash and index keys", () => {
		const id = apiTimingProcedureId("query", "task.list");
		expect(id).toBe("query:task.list");
		expect(apiTimingKey("2026-12-06T14", id)).toBe(
			"api-timings:v1:calls:2026-12-06T14:query:task.list",
		);
		expect(apiTimingIndexKey("2026-12-06T14")).toBe(
			"api-timings:v1:procedures:2026-12-06T14",
		);
	});

	test("puts a path that is not a router path in one bucket", () => {
		expect(apiTimingProcedureId("mutation", "task.list:../x y")).toBe(
			"mutation:unknown",
		);
		expect(apiTimingProcedureId("query", "")).toBe("query:unknown");
		expect(apiTimingProcedureId("query", "a".repeat(129))).toBe(
			"query:unknown",
		);
	});
});

describe("api timing buckets", () => {
	test("a bound is the inclusive upper edge of its bucket", () => {
		expect(apiTimingBucketField(apiTimingBucketIndex(0))).toBe("le:5");
		expect(apiTimingBucketField(apiTimingBucketIndex(5))).toBe("le:5");
		expect(apiTimingBucketField(apiTimingBucketIndex(5.1))).toBe("le:10");
		expect(apiTimingBucketField(apiTimingBucketIndex(30_000))).toBe("le:30000");
		expect(apiTimingBucketField(apiTimingBucketIndex(30_001))).toBe("le:inf");
	});
});

describe("parseApiTimingHash", () => {
	test("reads numbers and numeric strings and defaults the rest to zero", () => {
		const counters = parseApiTimingHash({
			count: "3",
			server_error: 1,
			duration_ms_sum: "420",
			"le:200": 2,
			"le:inf": "1",
			other: "ignored",
		});
		expect(counters.count).toBe(3);
		expect(counters.clientErrors).toBe(0);
		expect(counters.serverErrors).toBe(1);
		expect(counters.durationMsSum).toBe(420);
		expect(counters.buckets).toHaveLength(API_TIMING_BUCKET_COUNT);
		expect(counters.buckets[5]).toBe(2);
		expect(counters.buckets[API_TIMING_BUCKET_COUNT - 1]).toBe(1);
	});

	test("sums hours", () => {
		const total = sumApiTimingCounters([
			parseApiTimingHash({ count: 2, client_error: 1, "le:5": 2 }),
			parseApiTimingHash({ count: 1, duration_ms_sum: 40, "le:50": 1 }),
		]);
		expect(total.count).toBe(3);
		expect(total.clientErrors).toBe(1);
		expect(total.durationMsSum).toBe(40);
		expect(total.buckets.slice(0, 4)).toEqual([2, 0, 0, 1]);
	});
});

describe("apiTimingPercentiles", () => {
	test("is null for an empty histogram", () => {
		expect(apiTimingPercentiles(histogram({}))).toBeNull();
	});

	test("interpolates inside the bucket that holds the rank", () => {
		const percentiles = apiTimingPercentiles(histogram({ "le:200": 100 }));
		expect(percentiles).toEqual({ p50: 150, p95: 195, p99: 199 });
	});

	test("finds the bucket across a spread", () => {
		const percentiles = apiTimingPercentiles(
			histogram({ "le:50": 90, "le:1000": 8, "le:5000": 2 }),
		);
		expect(percentiles?.p50).toBeCloseTo(20 + (30 * 50) / 90);
		expect(percentiles?.p95).toBeCloseTo(500 + (500 * 5) / 8);
		expect(percentiles?.p99).toBeCloseTo(2_000 + (3_000 * 1) / 2);
	});

	test("reports the last bound for the overflow bucket", () => {
		expect(apiTimingPercentiles(histogram({ "le:inf": 4 }))).toEqual({
			p50: 30_000,
			p95: 30_000,
			p99: 30_000,
		});
	});
});
