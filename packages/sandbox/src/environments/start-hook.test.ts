import { describe, expect, test } from "bun:test";
import { waitForStartHook } from "./start-hook";

function wait(stamps: string[]) {
	const slept: number[] = [];
	const box = {
		runCommand: async () => ({ stdout: async () => stamps.shift() ?? "" }),
	} as never;
	const clock = {
		now: () => slept.reduce((sum, ms) => sum + ms, 0),
		sleep: async (ms: number) => {
			slept.push(ms);
		},
	};
	return { slept, outcome: waitForStartHook(box, clock) };
}

describe("waitForStartHook", () => {
	test("waits for the hook's end stamp, whatever it is, and gives up after 5 min", async () => {
		const failed = wait(["", "", "hook.failed exit=1 ms=7321"]);
		expect(await failed.outcome).toBe("hook.failed exit=1 ms=7321");
		expect(failed.slept).toEqual([5_000, 5_000]);
		const never = wait([]);
		expect(await never.outcome).toBe("no outcome within 5 min");
		expect(never.slept).toHaveLength(61);
	});
});
