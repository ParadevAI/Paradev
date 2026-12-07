import { expect, test } from "bun:test";
import {
	newClientLiveness,
	recordPong,
	takeRoundTripSummary,
} from "./terminal";

test("a pong answers the oldest ping and a pong with no ping gives no round trip", () => {
	const liveness = newClientLiveness({}, 0);
	liveness.pingsSentAt.push(1_000, 16_000);
	expect(recordPong(liveness, 1_250)).toBe(250);
	expect(recordPong(liveness, 16_400)).toBe(400);
	expect(recordPong(liveness, 17_000)).toBeUndefined();
	expect(takeRoundTripSummary(liveness, 60_000)).toBeNull();
	liveness.pingsSentAt.push(299_000);
	recordPong(liveness, 299_900);
	expect(takeRoundTripSummary(liveness, 300_000)).toEqual({
		count: 3,
		minMs: 250,
		medianMs: 400,
		maxMs: 900,
	});
	expect(liveness.roundTripsMs).toEqual([]);
});
