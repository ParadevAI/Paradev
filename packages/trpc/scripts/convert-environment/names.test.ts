import { expect, test } from "bun:test";
import { createOwnScratch, isScratch, newRunId, runPrefix } from "./names";

test("a run's names share one prefix that only scratch matches", () => {
	const run = newRunId();
	expect(run).toMatch(/^[0-9a-f]{6}$/);
	const prefix = runPrefix("5dab7a78-1111-2222-3333-444455556666", run);
	expect(prefix).toBe(`conv-5dab7a78-${run}-`);
	expect(isScratch(`${prefix}src`, prefix)).toBe(true);
	expect(isScratch(`${prefix}chk`)).toBe(true);
	expect(isScratch(`conv-5dab7a78-${run}x-src`)).toBe(false);
	expect(isScratch("conv-5dab7a78-abcdef-src", prefix)).toBe(false);
	expect(isScratch("tpl-5dab7a78-72b1ec6d-sfo1")).toBe(false);
	expect(isScratch("agent-tools-sfo1-034bae0cc07b")).toBe(false);
});

test("a scratch create that finds its own name already made takes that box; another run's name, any other name or error still throws", async () => {
	const prefix = "conv-5dab7a78-abc123-";
	const taken = new Error(
		`Status code 400 is not ok: A sandbox with the name '${prefix}new' already exists for this project.`,
	);
	const fail = (error: Error) => () => Promise.reject(error);
	const existing = () => Promise.resolve("existing");
	expect(
		await createOwnScratch(`${prefix}new`, prefix, fail(taken), existing),
	).toBe("existing");
	await expect(
		createOwnScratch("conv-5dab7a78-def456-new", prefix, fail(taken), existing),
	).rejects.toBe(taken);
	await expect(
		createOwnScratch(
			"ws-5dab7a785dab7a785dab7a78",
			prefix,
			fail(taken),
			existing,
		),
	).rejects.toBe(taken);
	const other = new Error("Status code 429 is not ok");
	await expect(
		createOwnScratch(`${prefix}new`, prefix, fail(other), existing),
	).rejects.toBe(other);
	expect(
		await createOwnScratch(
			`${prefix}new`,
			prefix,
			() => Promise.resolve("made"),
			existing,
		),
	).toBe("made");
});
