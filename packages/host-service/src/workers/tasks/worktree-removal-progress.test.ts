import { afterEach, beforeEach, expect, test } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { opendir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sampleRemoval } from "./worktree-removal-progress";

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "worktree-progress-"));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

test("detects removal below unchanged ancestors and a persistent file", async () => {
	writeFileSync(join(root, ".git"), "keep");
	const dir = join(root, "d/".repeat(90), "node_modules");
	mkdirSync(dir, { recursive: true });
	const file = join(dir, "entry");
	writeFileSync(file, "");
	const first = await sampleRemoval(root, new Set());
	unlinkSync(file);
	const second = await sampleRemoval(root, first.entries);
	expect(second.progressed).toBe(true);
	expect((await sampleRemoval(root, second.entries)).progressed).toBe(false);
});

test("an existing entry falling outside the sample is not progress", async () => {
	for (let i = 0; i < 32; i++) writeFileSync(join(root, String(i)), "");
	const all = new Set(
		Array.from({ length: 32 }, (_, i) => join(root, String(i))),
	);
	const sample = await sampleRemoval(root, all);
	expect(sample.entries.size).toBeLessThan(all.size);
	expect(sample.progressed).toBe(false);
});

test("does not descend into a symlink or probe an old path through it", async () => {
	const link = join(root, "link");
	symlinkSync(root, link, "junction");
	const sample = await sampleRemoval(root, new Set([join(link, "gone")]));
	expect(sample.entries).toEqual(new Set([link]));
	expect(sample.progressed).toBe(false);
});

test("closes the parent directory before opening a child", async () => {
	const child = join(root, "child");
	mkdirSync(child);
	const file = join(child, "file");
	writeFileSync(file, "");
	let open = 0;
	let peak = 0;
	async function* trackedEntries(path: string) {
		open++;
		peak = Math.max(peak, open);
		try {
			yield* await opendir(path);
		} finally {
			open--;
		}
	}
	const sample = await sampleRemoval(root, new Set(), async (path) =>
		trackedEntries(path),
	);
	expect(sample.entries.has(file)).toBe(true);
	expect(peak).toBe(1);
	expect(open).toBe(0);
});
