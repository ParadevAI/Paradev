import { describe, expect, test } from "bun:test";
import {
	API_TIMINGS_DISABLED_KEY,
	API_TIMINGS_TTL_SECONDS,
} from "@superset/shared/api-timings";
import {
	type ApiTiming,
	createApiTimingRecorder,
	ERROR_REPORT_INTERVAL_MS,
	KILL_SWITCH_RECHECK_MS,
	MAX_PENDING_KEYS,
} from "./recorder";

const HOUR_MS = 60 * 60 * 1000;
const START = Date.UTC(2026, 11, 6, 14, 30);
const LIST_KEY = "api-timings:v1:calls:2026-12-06T14:query:task.list";
const INDEX_KEY = "api-timings:v1:procedures:2026-12-06T14";

type Command = [name: string, key: string, ...rest: Array<string | number>];

function harness(options: { failExec?: boolean } = {}) {
	const state = {
		at: START,
		disabled: false,
		failExec: options.failExec ?? false,
		holdExec: null as Promise<void> | null,
		gets: [] as string[],
		batches: [] as Command[][],
		deferred: [] as Promise<unknown>[],
		errors: [] as unknown[],
	};
	const recorder = createApiTimingRecorder({
		store: {
			get: async (key) => {
				state.gets.push(key);
				return state.disabled ? "1" : null;
			},
			pipeline: () => {
				const commands: Command[] = [];
				return {
					hincrby: (key, field, increment) =>
						commands.push(["hincrby", key, field, increment]),
					sadd: (key, member) => commands.push(["sadd", key, member]),
					expire: (key, seconds) => commands.push(["expire", key, seconds]),
					exec: async () => {
						await state.holdExec;
						if (state.failExec) throw new Error("redis is down");
						state.batches.push(commands);
					},
				};
			},
		},
		now: () => state.at,
		defer: (work) => state.deferred.push(work),
		onError: (error) => state.errors.push(error),
	});
	const settle = () => Promise.all(state.deferred);
	return { state, recorder, settle };
}

const call = (overrides: Partial<ApiTiming> = {}): ApiTiming => ({
	kind: "query",
	path: "task.list",
	outcome: "ok",
	durationMs: 42,
	...overrides,
});

describe("createApiTimingRecorder", () => {
	test("writes one call as hash increments, a ttl and an index entry", async () => {
		const { state, recorder, settle } = harness();
		recorder.record(call());
		await settle();
		expect(state.gets).toEqual([API_TIMINGS_DISABLED_KEY]);
		expect(state.batches).toEqual([
			[
				["hincrby", LIST_KEY, "count", 1],
				["hincrby", LIST_KEY, "duration_ms_sum", 42],
				["hincrby", LIST_KEY, "le:50", 1],
				["expire", LIST_KEY, API_TIMINGS_TTL_SECONDS],
				["sadd", INDEX_KEY, "query:task.list"],
				["expire", INDEX_KEY, API_TIMINGS_TTL_SECONDS],
			],
		]);
	});

	test("counts each error class in its own field", async () => {
		const { state, recorder, settle } = harness();
		recorder.record(call({ outcome: "client_error" }));
		recorder.record(call({ outcome: "server_error" }));
		recorder.record(call({ outcome: "server_error" }));
		await settle();
		expect(state.batches[0]).toContainEqual([
			"hincrby",
			LIST_KEY,
			"client_error",
			1,
		]);
		expect(state.batches[0]).toContainEqual([
			"hincrby",
			LIST_KEY,
			"server_error",
			2,
		]);
		expect(state.batches[0]).toContainEqual(["hincrby", LIST_KEY, "count", 3]);
	});

	test("sets the ttl and index once for a key, then only increments", async () => {
		const { state, recorder, settle } = harness();
		recorder.record(call());
		await settle();
		recorder.record(call({ durationMs: 3 }));
		await settle();
		expect(state.batches[1]).toEqual([
			["hincrby", LIST_KEY, "count", 1],
			["hincrby", LIST_KEY, "duration_ms_sum", 3],
			["hincrby", LIST_KEY, "le:5", 1],
		]);
		expect(state.gets).toHaveLength(1);
	});

	test("sets the ttl again in the next hour", async () => {
		const { state, recorder, settle } = harness();
		recorder.record(call());
		await settle();
		state.at += HOUR_MS;
		recorder.record(call());
		await settle();
		expect(state.batches[1]).toContainEqual([
			"expire",
			"api-timings:v1:calls:2026-12-06T15:query:task.list",
			API_TIMINGS_TTL_SECONDS,
		]);
	});

	test("batches calls that arrive while a write is in flight", async () => {
		const { state, recorder, settle } = harness();
		let release = () => {};
		state.holdExec = new Promise((resolve) => {
			release = resolve;
		});
		recorder.record(call());
		recorder.record(call());
		recorder.record(call());
		expect(state.deferred).toHaveLength(1);
		release();
		await settle();
		expect(state.batches).toHaveLength(1);
		expect(state.batches[0]).toContainEqual(["hincrby", LIST_KEY, "count", 3]);
	});

	test("the kill switch stops writes until it is cleared", async () => {
		const { state, recorder, settle } = harness();
		state.disabled = true;
		recorder.record(call());
		await settle();
		recorder.record(call());
		expect(state.deferred).toHaveLength(1);
		expect(state.batches).toEqual([]);

		state.disabled = false;
		state.at += KILL_SWITCH_RECHECK_MS;
		recorder.record(call());
		await settle();
		expect(state.gets).toHaveLength(2);
		expect(state.batches[0]).toContainEqual(["hincrby", LIST_KEY, "count", 1]);
	});

	test("a failed write is dropped and reported once per interval", async () => {
		const { state, recorder, settle } = harness({ failExec: true });
		recorder.record(call());
		await settle();
		recorder.record(call());
		await settle();
		expect(state.errors).toHaveLength(1);

		state.failExec = false;
		state.at += ERROR_REPORT_INTERVAL_MS;
		recorder.record(call());
		await settle();
		expect(state.batches).toHaveLength(1);
		expect(state.batches[0]).toContainEqual(["hincrby", LIST_KEY, "count", 1]);
		expect(state.batches[0]).toContainEqual([
			"expire",
			LIST_KEY,
			API_TIMINGS_TTL_SECONDS,
		]);
	});

	test("a store that throws does not throw into the caller", async () => {
		const errors: unknown[] = [];
		const recorder = createApiTimingRecorder({
			store: {
				get: async () => null,
				pipeline: () => {
					throw new Error("no pipeline");
				},
			},
			now: () => START,
			defer: () => {
				throw new Error("no defer");
			},
			onError: (error) => errors.push(error),
		});
		expect(() => recorder.record(call())).not.toThrow();
		expect(errors).toHaveLength(1);
	});

	test("holds a bounded number of keys between writes", async () => {
		const { state, recorder, settle } = harness();
		for (let index = 0; index < MAX_PENDING_KEYS + 5; index++) {
			recorder.record(call({ path: `p${index}` }));
		}
		await settle();
		const keys = new Set(state.batches.flat().map(([, key]) => key));
		keys.delete(INDEX_KEY);
		expect(keys.size).toBe(MAX_PENDING_KEYS);
	});
});
