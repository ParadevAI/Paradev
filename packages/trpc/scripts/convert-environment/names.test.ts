import { expect, test } from "bun:test";
import { isScratch, newRunId, runPrefix } from "./names";

test("a run's names share one prefix that only scratch matches", () => {
	const run = newRunId();
	expect(run).toMatch(/^[0-9a-z]{6}$/);
	const prefix = runPrefix("5dab7a78-1111-2222-3333-444455556666", run);
	expect(prefix).toBe(`conv-5dab7a78-${run}-`);
	expect(isScratch(`${prefix}src`, prefix)).toBe(true);
	expect(isScratch(`${prefix}chk`)).toBe(true);
	expect(isScratch(`conv-5dab7a78-${run}x-src`)).toBe(false);
	expect(isScratch("conv-5dab7a78-abcdef-src", prefix)).toBe(false);
	expect(isScratch("tpl-5dab7a78-72b1ec6d-sfo1")).toBe(false);
	expect(isScratch("agent-tools-sfo1-034bae0cc07b")).toBe(false);
});
