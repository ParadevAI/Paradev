import { expect, test } from "bun:test";
import {
	newClientLiveness,
	recordPing,
	recordPong,
	takeRoundTripSummary,
} from "./terminal";

test("each pong matches its own ping, and a pong with no ping gives no round trip", () => {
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
	expect(liveness.roundTripsMs).toEqual([]);

	const stalled = newClientLiveness({}, 0);
	for (let i = 0; i < 10; i++) recordPing(stalled, i * 15_000);
	expect(recordPong(stalled, 150_100)).toBeUndefined();
	expect(recordPong(stalled, 150_200)).toBeUndefined();
	expect(recordPong(stalled, 150_300)).toBe(120_300);
});
