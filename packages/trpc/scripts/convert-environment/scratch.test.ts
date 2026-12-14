import { expect, test } from "bun:test";
import {
	KEEP_ALIVE_WINDOW_MS,
	keepAlive,
	SCRATCH_TIMEOUT_MS,
	SessionResumed,
	topUpFor,
} from "./box";
import { LONGEST_RUN_MS, SWEEP_AGE_MS } from "./names";
import {
	cleanedLine,
	deleteScratch,
	exitCode,
	Run,
	type ScratchOps,
} from "./scratch";

const PREFIX = "conv-5dab7a78-abc123-";

function fakeProject() {
	const boxes = new Set<string>();
	const drives = new Set<string>();
	const createdAt = new Map<string, number>();
	const listed = (names: Set<string>, prefix: string) =>
		[...names]
			.filter((name) => name.startsWith(prefix))
			.map((name) => ({ name, createdAt: createdAt.get(name) ?? 0 }));
	const ops: ScratchOps = {
		boxes: async (prefix) => listed(boxes, prefix),
		drives: async (prefix) => listed(drives, prefix),
		deleteBox: async (name) => boxes.delete(name),
		deleteDrive: async (name) => drives.delete(name),
	};
	return { boxes, drives, createdAt, ops };
}

const TEMPLATE = "tpl-5dab7a78-72b1ec6d-sfo1";
test.each([
	["commits: the drive is kept", true, 2, [], [TEMPLATE]],
	["returns false: the drive is deleted", false, 3, [], []],
	[
		"throws, so may have committed: the drive is kept and left",
		"throws",
		3,
		[`${TEMPLATE} (record unknown)`],
		[TEMPLATE],
	],
] as const)("a record in flight when cleanup starts %s", async (_, outcome, total, left, drives) => {
	const project = fakeProject();
	const run = new Run(PREFIX, project.ops);
	project.boxes.add(`${PREFIX}chk`);
	project.drives.add(`${PREFIX}drive`);
	project.drives.add(run.extraDrive(TEMPLATE));
	let settle = () => {};
	const recorded = run.record(
		TEMPLATE,
		() =>
			new Promise<boolean>((resolve, reject) => {
				settle = () =>
					outcome === "throws" ? reject(new Error("reset")) : resolve(outcome);
			}),
	);
	const cleaned = run.cleanUp();
	settle();
	await recorded.catch(() => {});
	expect(await cleaned).toEqual({ total, left: [...left] });
	expect([...project.drives]).toEqual([...drives]);
	expect(project.boxes.size).toBe(0);
});

test("cleanup waits for a create in flight, deletes what it made, and refuses creates and records after it starts", async () => {
	const project = fakeProject();
	const run = new Run(PREFIX, project.ops);
	let finish = () => {};
	const made = run.make(
		() =>
			new Promise<void>((resolve) => {
				finish = () => {
					project.boxes.add(`${PREFIX}src`);
					resolve();
				};
			}),
	);
	const cleaned = run.cleanUp();
	finish();
	await made;
	expect(await cleaned).toEqual({ total: 1, left: [] });
	expect(run.cleanUp()).toBe(cleaned);
	await expect(
		run.make(async () => project.boxes.add(`${PREFIX}new`)),
	).rejects.toThrow("cleanup has started");
	await expect(run.record("tpl-x", async () => true)).rejects.toThrow(
		"cleanup has started",
	);
	expect(project.boxes.size).toBe(0);
});

test("a delete that does not take is reported as left, not cleaned", async () => {
	const project = fakeProject();
	project.drives.add(`${PREFIX}drive`);
	const run = new Run(PREFIX, {
		...project.ops,
		deleteDrive: async () => false,
	});
	expect(await run.cleanUp()).toEqual({ total: 1, left: [`${PREFIX}drive`] });
});

test("a listing that throws in cleanup is NOT CLEANED and exits 3", async () => {
	const project = fakeProject();
	const run = new Run(PREFIX, {
		...project.ops,
		boxes: async () => {
			throw new Error("listing down");
		},
	});
	const cleaned = await run.cleanUp();
	expect(cleanedLine(cleaned)).toBe(
		"NOT CLEANED, number left unknown: (cleanup failed: Error: listing down)",
	);
	expect(exitCode("PASS", cleaned)).toBe(3);
});

test("the sweep deletes scratch older than three hours and keeps newer scratch", async () => {
	const project = fakeProject();
	project.boxes.add(`${PREFIX}old`);
	project.boxes.add(`${PREFIX}new`);
	project.createdAt.set(`${PREFIX}old`, Date.now() - SWEEP_AGE_MS - 60_000);
	project.createdAt.set(`${PREFIX}new`, Date.now() - SWEEP_AGE_MS + 60_000);
	expect(await deleteScratch("conv-", SWEEP_AGE_MS, project.ops)).toEqual({
		total: 1,
		left: [],
	});
	expect([...project.boxes]).toEqual([`${PREFIX}new`]);
});

test("the sweep never takes a box of the longest run, kept alive through its last command", () => {
	expect(LONGEST_RUN_MS + KEEP_ALIVE_WINDOW_MS).toBeLessThan(SWEEP_AGE_MS);
	expect(SCRATCH_TIMEOUT_MS).toBeGreaterThanOrEqual(KEEP_ALIVE_WINDOW_MS);
});

test("a command tops up a session with less than the window left, and leaves one with enough alone", () => {
	const now = Date.parse("2026-12-12T21:00:00Z");
	const at = (minutes: number) => new Date(now + minutes * 60_000);
	expect(topUpFor(at(10), now, 45 * 60_000)).toBe(35 * 60_000);
	expect(topUpFor(at(-1), now, 45 * 60_000)).toBe(46 * 60_000);
	expect(topUpFor(at(42), now, 45 * 60_000)).toBe(5 * 60_000);
	expect(topUpFor(at(60), now, 45 * 60_000)).toBe(0);
	expect(topUpFor(undefined, now, 45 * 60_000)).toBe(0);
});

test("a failed extend ends the run only when little time is left or the session resumed", async () => {
	const now = Date.parse("2026-12-12T21:00:00Z");
	const failing = (minutesLeft: number, error = new Error("503")) => ({
		expiresAt: new Date(now + minutesLeft * 60_000),
		extendTimeout: () => Promise.reject(error),
	});
	await expect(keepAlive(failing(40), now)).resolves.toBeUndefined();
	await expect(keepAlive(failing(5), now)).rejects.toThrow("503");
	await expect(
		keepAlive(failing(40, new SessionResumed("resumed")), now),
	).rejects.toThrow("resumed");
});
