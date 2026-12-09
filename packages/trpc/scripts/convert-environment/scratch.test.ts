import { expect, test } from "bun:test";
import { Run, type ScratchOps } from "./scratch";

const PREFIX = "conv-5dab7a78-abc123-";

function fakeProject() {
	const boxes = new Set<string>();
	const drives = new Set<string>();
	const listed = (names: Set<string>, prefix: string) =>
		[...names]
			.filter((name) => name.startsWith(prefix))
			.map((name) => ({ name, createdAt: 0 }));
	const ops: ScratchOps = {
		boxes: async (prefix) => listed(boxes, prefix),
		drives: async (prefix) => listed(drives, prefix),
		deleteBox: async (name) => boxes.delete(name),
		deleteDrive: async (name) => drives.delete(name),
	};
	return { boxes, drives, ops };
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
