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
		driveExists: async (name) => drives.has(name),
	};
	return { boxes, drives, ops };
}

test("a record in flight when cleanup starts keeps its drive if it commits, and loses it if it does not", async () => {
	for (const committed of [true, false]) {
		const project = fakeProject();
		const run = new Run(PREFIX, project.ops);
		project.boxes.add(`${PREFIX}chk`);
		project.drives.add(`${PREFIX}drive`);
		const template = run.extraDrive("tpl-5dab7a78-72b1ec6d-sfo1");
		project.drives.add(template);
		let commit = (_: boolean) => {};
		const recorded = run.record(
			template,
			() => new Promise((resolve) => (commit = resolve)),
		);
		const cleaned = run.cleanUp();
		commit(committed);
		expect(await recorded).toBe(committed);
		expect(await cleaned).toEqual({ total: committed ? 2 : 3, left: [] });
		expect([...project.drives]).toEqual(committed ? [template] : []);
		expect(project.boxes.size).toBe(0);
	}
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
