import { afterEach, describe, expect, jest, test } from "bun:test";
import type { LeaderboardPayload } from "../../trpc/router/usage/history/leaderboard-days";
import {
	publishWindowDays,
	startLeaderboardPublisher,
} from "./leaderboard-publisher";

const DAY = 24 * 60 * 60 * 1000;
const INTERVAL = 1_000;

afterEach(() => jest.useRealTimers());

function payload(output: number): LeaderboardPayload {
	return {
		payloadVersion: 2,
		pricingTableUpdated: "2026-12-01",
		days: [{ day: "2026-12-10", output } as LeaderboardPayload["days"][number]],
		factoryDays: [],
	};
}

async function advance(ms: number) {
	jest.advanceTimersByTime(ms);
	for (let i = 0; i < 20; i++) await Promise.resolve();
}

function setup(state: {
	participating: boolean;
	output: number;
	fail?: boolean;
}) {
	jest.useFakeTimers();
	const windows: number[] = [];
	const published: number[] = [];
	let clock = 0;
	const stop = startLeaderboardPublisher({
		participating: async () => state.participating,
		buildPayload: async (days) => {
			windows.push(days);
			return payload(state.output);
		},
		publish: async (batch) => {
			if (state.fail) throw new Error("offline");
			published.push(batch.days[0]?.output ?? -1);
		},
		now: () => clock,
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
		const state = { participating: false, output: 1 };
		const run = setup(state);
		await run.tick(0);
		await run.tick();
		run.stop();
		expect(run.windows).toEqual([]);
		expect(run.published).toEqual([]);
	});

	test("backfills on the first publish, then sends only changed usage", async () => {
		const state = { participating: true, output: 1 };
		const run = setup(state);
		await run.tick(0);
		await run.tick();
		state.output = 2;
		await run.tick();
		run.stop();
		expect(run.windows).toEqual([30, 2, 2]);
		expect(run.published).toEqual([1, 2]);
	});

	test("resends after a failed publish", async () => {
		const state = { participating: true, output: 1, fail: true };
		const run = setup(state);
		await run.tick(0);
		state.fail = false;
		await run.tick();
		run.stop();
		expect(run.windows).toEqual([30, 30]);
		expect(run.published).toEqual([1]);
	});

	test("publishes again in full after the user rejoins", async () => {
		const state = { participating: true, output: 1 };
		const run = setup(state);
		await run.tick(0);
		state.participating = false;
		await run.tick();
		state.participating = true;
		await run.tick();
		run.stop();
		expect(run.windows).toEqual([30, 30]);
		expect(run.published).toEqual([1, 1]);
	});
});

describe("publishWindowDays", () => {
	test("widens to cover the time since the last publish, within bounds", () => {
		expect(publishWindowDays(null, 0)).toBe(30);
		expect(publishWindowDays(0, 1_000)).toBe(2);
		expect(publishWindowDays(0, 6 * DAY)).toBe(7);
		expect(publishWindowDays(0, 400 * DAY)).toBe(30);
		expect(publishWindowDays(5 * DAY, 0)).toBe(2);
	});
});
