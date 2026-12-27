import { describe, expect, test } from "bun:test";
import { replacementStep } from "./replacementStep";

describe("replacementStep", () => {
	test.each([
		["not polled yet", undefined, "wait"],
		["not live yet", { live: false, session: null }, "wait"],
		[
			"live but starting",
			{ live: true, session: { status: "starting" } },
			"wait",
		],
		["live and idle", { live: true, session: { status: "idle" } }, "ready"],
		["dead", { live: false, session: { status: "dead" } }, "dead"],
	] as const)("%s", (_, state, step) => {
		expect(replacementStep(state)).toBe(step);
	});
});
