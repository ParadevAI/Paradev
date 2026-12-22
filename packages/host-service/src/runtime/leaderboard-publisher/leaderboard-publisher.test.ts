import { afterEach, describe, expect, jest, test } from "bun:test";
import type { LeaderboardPayload } from "../../trpc/router/usage/history/leaderboard-days";
import {
	publishWindowDays,
	retryDelayMs,
	startLeaderboardPublisher,
} from "./leaderboard-publisher";
import type { PublisherState } from "./publisher-state";

const DAY = 24 * 60 * 60 * 1000;
const INTERVAL = 1_000;
const START = Date.parse("2026-09-18T12:00:00.000Z");
const LAUNCH_BACKFILL = 52;

afterEach(() => jest.useRealTimers());

function payload(output: number): LeaderboardPayload {
	return {
		payloadVersion: 2,
		pricingTableUpdated: "2026-12-01",
		days: [{ day: "2026-09-18", output } as LeaderboardPayload["days"][number]],
		factoryDays: [],
	};
}

async function advance(ms: number) {
	jest.advanceTimersByTime(ms);
	for (let i = 0; i < 20; i++) await Promise.resolve();
}

function setup(state: {
	participating: boolean;
	optedInAt?: Date;
	output: number;
	fail?: boolean;
	refuse?: boolean;
	saved?: { value: PublisherState | null; writes: number };
}) {
	jest.useFakeTimers();
	const windows: number[] = [];
	const published: number[] = [];
	let clock = START;
	const stop = startLeaderboardPublisher({
		participation: async () => ({
			participating: state.participating,
			optedInAt: state.participating
				? (state.optedInAt ?? new Date(START))
				: null,
		}),
		buildPayload: async (days) => {
			windows.push(days);
			return payload(state.output);
		},
		publish: async (batch) => {
			if (state.refuse) {
				throw Object.assign(new Error("Too many machines"), {
					data: { code: "BAD_REQUEST" },
				});
			}
			if (state.fail) throw new Error("offline");
			published.push(batch.days[0]?.output ?? -1);
		},
		now: () => clock,
		state: state.saved
			? {
					load: async () => state.saved?.value ?? null,
					save: async (value) => {
						if (!state.saved) return;
						state.saved.value = value;
						state.saved.writes += 1;
					},
				}
			: undefined,
		firstDelayMs: 0,
		intervalMs: INTERVAL,
	});
	return {
		windows,
		published,
		tick: async (ms = INTERVAL) => {
			clock += ms;
			await advance(ms);
		},
		stop,
	};
}

describe("startLeaderboardPublisher", () => {
	test("does not read usage on a host whose user is not on the leaderboard", async () => {
		const run = setup({ participating: false, output: 1 });
		await run.tick(0);
		await run.tick();
		run.stop();
		expect(run.windows).toEqual([]);
		expect(run.published).toEqual([]);
	});

	test("backfills to launch day first, then sends only changed usage", async () => {
		const state = { participating: true, output: 1 };
		const run = setup(state);
		await run.tick(0);
		await run.tick();
		state.output = 2;
		await run.tick();
		run.stop();
		expect(run.windows).toEqual([LAUNCH_BACKFILL, 2, 2]);
		expect(run.published).toEqual([1, 2]);
	});

	test("resends after a failed publish", async () => {
		const state = { participating: true, output: 1, fail: true };
		const run = setup(state);
		await run.tick(0);
		state.fail = false;
		await run.tick();
		run.stop();
		expect(run.windows).toEqual([LAUNCH_BACKFILL, LAUNCH_BACKFILL]);
		expect(run.published).toEqual([1]);
	});

	test("after a restart, carries on from the saved state instead of backfilling", async () => {
		const saved = { value: null as PublisherState | null, writes: 0 };
		const first = setup({ participating: true, output: 1, saved });
		await first.tick(0);
		first.stop();
		expect(first.windows).toEqual([LAUNCH_BACKFILL]);

		const second = setup({ participating: true, output: 1, saved });
		await second.tick(0);
		await second.tick();
		second.stop();
		expect(second.windows).toEqual([2, 2]);
		expect(second.published).toEqual([]);
	});

	test("does not write state on every check for a user who is not opted in", async () => {
		const saved = { value: null as PublisherState | null, writes: 0 };
		const run = setup({ participating: false, output: 1, saved });
		await run.tick(0);
		await run.tick();
		run.stop();
		expect(saved.writes).toBe(0);
	});

	test("waits longer after each failure instead of rescanning every interval", async () => {
		const state = { participating: true, output: 1, fail: true };
		const run = setup(state);
		await run.tick(0);
		await run.tick();
		await run.tick();
		expect(run.windows.length).toBe(2);
		await run.tick();
		run.stop();
		expect(run.windows.length).toBe(3);
	});

	test("stops when the server refuses the host, until the user joins again", async () => {
		const state: {
			participating: boolean;
			output: number;
			refuse: boolean;
			optedInAt?: Date;
		} = { participating: true, output: 1, refuse: true };
		const run = setup(state);
		await run.tick(0);
		await run.tick();
		await run.tick();
		expect(run.windows).toEqual([LAUNCH_BACKFILL]);
		state.refuse = false;
		state.optedInAt = new Date(START + 3 * INTERVAL);
		await run.tick();
		run.stop();
		expect(run.windows).toEqual([LAUNCH_BACKFILL, LAUNCH_BACKFILL]);
		expect(run.published).toEqual([1]);
	});

	test("backfills again after the user leaves and rejoins between two checks", async () => {
		const state: { participating: boolean; output: number; optedInAt?: Date } =
			{ participating: true, output: 1 };
		const run = setup(state);
		await run.tick(0);
		state.optedInAt = new Date(START + INTERVAL);
		await run.tick();
		run.stop();
		expect(run.windows).toEqual([LAUNCH_BACKFILL, LAUNCH_BACKFILL]);
		expect(run.published).toEqual([1, 1]);
	});
});

describe("retryDelayMs", () => {
	test("doubles from one interval up to four hours", () => {
		const minute = 60_000;
		expect(retryDelayMs(1, 15 * minute)).toBe(15 * minute);
		expect(retryDelayMs(2, 15 * minute)).toBe(30 * minute);
		expect(retryDelayMs(3, 15 * minute)).toBe(60 * minute);
		expect(retryDelayMs(10, 15 * minute)).toBe(240 * minute);
	});
});

describe("publishWindowDays", () => {
	test("widens to cover the time since the last publish, within bounds", () => {
		expect(publishWindowDays(null, START)).toBe(LAUNCH_BACKFILL);
		expect(publishWindowDays(START, START + 1_000)).toBe(2);
		expect(publishWindowDays(START, START + 6 * DAY)).toBe(7);
		expect(publishWindowDays(START, START + 400 * DAY)).toBe(30);
		expect(publishWindowDays(START + 5 * DAY, START)).toBe(2);
	});
});
