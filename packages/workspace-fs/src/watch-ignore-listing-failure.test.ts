import { afterEach, expect, it } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { FsWatcherManager } from "./watch";
import type { NativeWatchBackend } from "./watch-backend";

const tempRoots: string[] = [];
const managers: FsWatcherManager[] = [];

afterEach(async () => {
	await Promise.all(managers.splice(0).map((m) => m.close()));
	await Promise.all(
		tempRoots
			.splice(0)
			.map((root) => fs.rm(root, { recursive: true, force: true })),
	);
});

it.each([
	["fails", new Error("fatal: not a git repository")],
	["times out", Object.assign(new Error("Command failed"), { killed: true })],
])("keeps node_modules pruned when the ignored-dir listing %s", async (_, failure) => {
	const rootPath = await fs.realpath(
		await fs.mkdtemp(path.join(os.tmpdir(), "watch-listing-failure-")),
	);
	tempRoots.push(rootPath);
	const attaches: string[][] = [];
	const backend: NativeWatchBackend = {
		name: "fake-chokidar",
		watchesEachEntry: true,
		subscribe: async (request) => {
			attaches.push(request.ignore);
			return { unsubscribe: async () => {} };
		},
	};
	let listing: Promise<string[]> = Promise.resolve(["node_modules"]);
	const manager = new FsWatcherManager({
		backend,
		debounceMs: 1,
		useDefaultIgnores: false,
		listGitIgnoredDirs: () => listing,
		findNestedRepoRoots: async () => ({ roots: [], truncated: false }),
	});
	managers.push(manager);
	await manager.subscribe({ absolutePath: rootPath }, () => {});

	listing = Promise.reject(failure);
	await manager.refreshIgnores(rootPath);

	expect(attaches.map((ignore) => ignore.includes("node_modules/**"))).toEqual([
		true,
	]);
	expect(
		manager.isPathPruned(rootPath, path.join(rootPath, "node_modules/a.js")),
	).toBe(true);
});
