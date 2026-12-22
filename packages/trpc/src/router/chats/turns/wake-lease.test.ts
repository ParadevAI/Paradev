import { expect, test } from "bun:test";
import { wakeWaitMs } from "./wake-lease";

test("the wait for another server's wake grows from 1 s to 5 s, so four minutes take 50 checks", () => {
	expect([0, 1, 2, 3, 4, 5, 40].map((checks) => wakeWaitMs(checks))).toEqual([
		1_000, 2_000, 3_000, 4_000, 5_000, 5_000, 5_000,
	]);
	let checks = 0;
	for (let waited = 0; waited < 240_000; checks++) waited += wakeWaitMs(checks);
	expect(checks).toBe(50);
});
