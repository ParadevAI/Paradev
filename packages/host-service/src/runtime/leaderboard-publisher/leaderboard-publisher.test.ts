import { afterEach, describe, expect, jest, test } from "bun:test";
import type { LeaderboardPayload } from "../../trpc/router/usage/history/leaderboard-days";
import {
	publishWindowDays,
	startLeaderboardPublisher,
} from "./leaderboard-publisher";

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

describe("publishWindowDays", () => {
	test("widens to cover the time since the last publish, within bounds", () => {
		expect(publishWindowDays(null, START)).toBe(LAUNCH_BACKFILL);
		expect(publishWindowDays(START, START + 1_000)).toBe(2);
		expect(publishWindowDays(START, START + 6 * DAY)).toBe(7);
		expect(publishWindowDays(START, START + 400 * DAY)).toBe(30);
		expect(publishWindowDays(START + 5 * DAY, START)).toBe(2);
	});
});
