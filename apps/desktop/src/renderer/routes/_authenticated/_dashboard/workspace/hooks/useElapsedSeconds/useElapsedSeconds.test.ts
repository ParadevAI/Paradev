import { describe, expect, test } from "bun:test";
import {
	type ElapsedClock,
	msUntilNextSecond,
	subscribeElapsedSeconds,
} from "./useElapsedSeconds";

function fakeClock(start: number) {
	let time = start;
	const timers = new Map<number, { at: number; callback: () => void }>();
	let nextId = 1;
	const delays: number[] = [];
	const clock: ElapsedClock = {
		now: () => time,
		setTimeout: (callback, ms) => {
			delays.push(ms);
			const id = nextId++;
			timers.set(id, { at: time + ms, callback });
			return id;
		},
		clearTimeout: (id) => timers.delete(id as number),
	};
	const advanceTo = (target: number, firstLateBy = 0) => {
		let lateBy = firstLateBy;
		for (;;) {
			const due = [...timers.entries()]
				.filter(([, t]) => t.at <= target)
				.sort((a, b) => a[1].at - b[1].at)[0];
			if (!due) break;
			timers.delete(due[0]);
			time = due[1].at + lateBy;
			lateBy = 0;
			due[1].callback();
		}
		time = target;
	};
	return { clock, delays, timers, advanceTo };
}

describe("msUntilNextSecond", () => {
	test("waits for the next whole elapsed second", () => {
		expect(msUntilNextSecond(1_000, 1_000)).toBe(1000);
		expect(msUntilNextSecond(1_000, 3_250)).toBe(750);
		expect(msUntilNextSecond(1_000, 4_000)).toBe(1000);
	});

	test("a start in the future waits until one second has passed", () => {
		expect(msUntilNextSecond(5_000, 4_500)).toBe(1500);
	});
});

describe("subscribeElapsedSeconds", () => {
	test("reports each new second once, on the second boundary", () => {
		const { clock, delays, advanceTo } = fakeClock(10_400);
		const seen: number[] = [];
		subscribeElapsedSeconds(10_000, (s) => seen.push(s), clock);
		expect(delays).toEqual([600]);
		advanceTo(13_999);
		expect(seen).toEqual([1, 2, 3]);
		expect(delays).toEqual([600, 1000, 1000, 1000]);
	});

	test("a late timer keeps the next one on the boundary", () => {
		const { clock, delays, advanceTo } = fakeClock(10_000);
		const seen: number[] = [];
		subscribeElapsedSeconds(10_000, (s) => seen.push(s), clock);
		advanceTo(11_000, 30);
		expect(seen).toEqual([1]);
		expect(delays).toEqual([1000, 970]);
	});

	test("an early timer does not report a repeat value", () => {
		const { clock, advanceTo } = fakeClock(10_000);
		const seen: number[] = [];
		subscribeElapsedSeconds(10_000, (s) => seen.push(s), clock);
		advanceTo(11_000, -5);
		expect(seen).toEqual([1]);
		advanceTo(11_999);
		expect(seen).toEqual([1]);
	});

	test("unsubscribe clears the pending timer", () => {
		const { clock, timers } = fakeClock(10_000);
		const stop = subscribeElapsedSeconds(10_000, () => {}, clock);
		expect(timers.size).toBe(1);
		stop();
		expect(timers.size).toBe(0);
	});
});
