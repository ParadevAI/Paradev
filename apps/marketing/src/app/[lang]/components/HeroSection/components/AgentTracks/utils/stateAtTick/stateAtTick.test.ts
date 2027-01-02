import { expect, test } from "bun:test";
import { AGENT_RUNS, LOOP_TICKS } from "@/lib/agent-runs";
import { stateAtTick } from "./stateAtTick";

test("shows the state of the newest visible cell", () => {
	const past = [["working", 5]] as const;
	const upcoming = [
		["attention", 2],
		["working", 3],
	] as const;
	const states = [0, 1, 2, 3, 5].map((tick) =>
		stateAtTick(past, upcoming, tick),
	);

	expect(states).toEqual([
		"working",
		"attention",
		"attention",
		"working",
		"working",
	]);
});

test("every agent has a planned state until the demo starts again", () => {
	for (const { task, upcoming } of AGENT_RUNS) {
		const planned = upcoming.reduce((total, [, cells]) => total + cells, 0);
		expect({ task, planned }).toEqual({ task, planned: LOOP_TICKS });
	}
});
