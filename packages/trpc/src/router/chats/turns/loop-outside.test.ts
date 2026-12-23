import { describe, expect, test } from "bun:test";
import { LOOP_OUTSIDE_FLAG, runtimeForFlag } from "./loop-outside";

const ORG = "6f1c2b8e-1d2a-4c55-9a3e-0b7f5d2c9e11";

const flags = (answer: () => Promise<boolean | undefined>) => ({
	isFeatureEnabled: (flag: string) =>
		flag === LOOP_OUTSIDE_FLAG ? answer() : Promise.resolve(undefined),
});

describe("runtimeForFlag", () => {
	test("runs in a function when the flag is on, else in the box", async () => {
		expect(
			await runtimeForFlag(
				flags(async () => true),
				ORG,
			),
		).toBe("function");
		expect(
			await runtimeForFlag(
				flags(async () => false),
				ORG,
			),
		).toBe("box");
		expect(
			await runtimeForFlag(
				flags(() => Promise.reject(new Error("offline"))),
				ORG,
			),
		).toBe("box");
	});
});
