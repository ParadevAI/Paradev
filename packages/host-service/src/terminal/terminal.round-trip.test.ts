import { expect, test } from "bun:test";
import {
	newClientLiveness,
	recordPing,
	recordPong,
	takeRoundTripSummary,
} from "./terminal";

test("a pong answers the oldest ping, and a pong with no ping gives no round trip", () => {
	const liveness = newClientLiveness({}, 0);
	recordPing(liveness, 1_000);
	recordPing(liveness, 16_000);
	expect(recordPong(liveness, 1_250)).toBe(250);
	expect(recordPong(liveness, 16_400)).toBe(400);
	expect(recordPong(liveness, 17_000)).toBeUndefined();
	expect(takeRoundTripSummary(liveness, 60_000)).toBeNull();
	recordPing(liveness, 299_000);
	recordPong(liveness, 299_900);
	expect(takeRoundTripSummary(liveness, 300_000)).toEqual({
		count: 3,
		minMs: 250,
		medianMs: 400,
		maxMs: 900,
	});
	expect(takeRoundTripSummary(liveness, 600_000)).toBeNull();

	const stalled = newClientLiveness({}, 0);
	for (let i = 0; i < 9; i++) recordPing(stalled, i * 15_000);
	expect(recordPong(stalled, 150_000)).toBeUndefined();
});

test("a detaching socket reports what it holds before five minutes, but not a lone sample", () => {
	const liveness = newClientLiveness({}, 0);
	recordPing(liveness, 0);
	recordPong(liveness, 120);
	expect(takeRoundTripSummary(liveness, 1_000, "detach")).toBeNull();
	recordPing(liveness, 15_000);
	recordPong(liveness, 15_080);
	expect(takeRoundTripSummary(liveness, 20_000, "detach")).toEqual({
		count: 2,
		minMs: 80,
		medianMs: 80,
		maxMs: 120,
	});
	expect(takeRoundTripSummary(liveness, 20_000, "detach")).toBeNull();
});
