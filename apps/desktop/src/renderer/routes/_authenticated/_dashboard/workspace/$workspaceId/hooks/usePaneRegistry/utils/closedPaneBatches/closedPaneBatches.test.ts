import { describe, expect, it } from "bun:test";
import { createClosedPaneBatches } from "./closedPaneBatches";

function setup() {
	const log: string[] = [];
	const shown: { id: string; panes: string[] }[] = [];
	let next = 0;
	const batches = createClosedPaneBatches<string>(
		{
			show: (batch) => shown.push({ id: batch.id, panes: [...batch.panes] }),
			hide: (id) => log.push(`hide ${id}`),
			restore: (pane) => log.push(`restore ${pane}`),
			stop: (pane) => log.push(`stop ${pane}`),
		},
		() => `t${++next}`,
	);
	return { batches, log, shown };
}

describe("createClosedPaneBatches", () => {
	it("stops every pane in the batch when its toast expires", () => {
		const { batches, log } = setup();
		batches.add("a");
		batches.expire("t1");
		expect(log).toEqual(["stop a"]);
	});

	it("restores without stopping on undo, and ignores the dismissal that follows", () => {
		const { batches, log } = setup();
		batches.add("a");
		batches.undo("t1");
		batches.expire("t1");
		expect(log).toEqual(["hide t1", "restore a"]);
	});

	it("merges a close into the pending batch and restores it newest first", () => {
		const { batches, log, shown } = setup();
		batches.add("a");
		batches.add("b");
		batches.expire("t1");
		expect(shown).toEqual([
			{ id: "t1", panes: ["a"] },
			{ id: "t2", panes: ["a", "b"] },
		]);
		expect(log).toEqual(["hide t1"]);
		batches.undo("t2");
		expect(log).toEqual(["hide t1", "hide t2", "restore b", "restore a"]);
	});

	it("stops the pending batch on flush and does nothing when none is pending", () => {
		const { batches, log } = setup();
		batches.flush();
		batches.add("a");
		batches.flush();
		batches.undo("t1");
		expect(log).toEqual(["hide t1", "stop a"]);
	});
});
