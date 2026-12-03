import { afterEach, expect, it } from "bun:test";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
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

it("keeps node_modules pruned across a reclone that deletes .gitignore, then .git, then node_modules", async () => {
	const rootPath = await fs.realpath(
		await fs.mkdtemp(path.join(os.tmpdir(), "watch-reclone-")),
	);
	tempRoots.push(rootPath);
	const at = (name: string) => path.join(rootPath, name);
	const fill = () => {
		writeFileSync(at(".gitignore"), "node_modules/\n");
		mkdirSync(at(".git"));
		mkdirSync(at("node_modules"));
	};
	fill();

	const attaches: string[][] = [];
	const backend: NativeWatchBackend = {
		name: "fake-chokidar",
		watchesEachEntry: true,
		subscribe: async (request) => {
			attaches.push(request.ignore);
			return { unsubscribe: async () => {} };
		},
	};
	const manager = new FsWatcherManager({
		backend,
		debounceMs: 1,
		useDefaultIgnores: false,
		shrinkSettleMs: 0,
		listGitIgnoredDirs: async (root) => {
			if (!existsSync(path.join(root, ".git"))) {
				throw new Error("fatal: not a git repository");
			}
			return existsSync(path.join(root, ".gitignore")) &&
				existsSync(path.join(root, "node_modules"))
				? ["node_modules"]
				: [];
		},
		findNestedRepoRoots: async () => ({ roots: [], truncated: false }),
	});
	managers.push(manager);
	await manager.subscribe({ absolutePath: rootPath }, () => {});

	rmSync(at(".gitignore"));
	const refreshWithoutRules = manager.refreshIgnores(rootPath);
	rmSync(at(".git"), { recursive: true });
	rmSync(at("node_modules"), { recursive: true });
	await refreshWithoutRules;
	fill();
	await manager.refreshIgnores(rootPath);

	expect(attaches.map((ignore) => ignore.includes("node_modules/**"))).toEqual([
		true,
	]);
	expect(manager.isPathPruned(rootPath, at("node_modules/a.js"))).toBe(true);
});
