import { afterEach, describe, expect, it } from "bun:test";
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

const failing = () => Promise.reject(new Error("git ls-files timed out"));

async function setup(listings: (() => Promise<string[]>)[]) {
	const rootPath = await fs.realpath(
		await fs.mkdtemp(path.join(os.tmpdir(), "watch-listing-failure-")),
	);
	tempRoots.push(rootPath);
	const attaches: string[][] = [];
	const backend: NativeWatchBackend = {
		name: "fake",
		watchesEachEntry: true,
		subscribe: async (request) => {
			attaches.push(request.ignore);
			return { unsubscribe: async () => {} };
		},
	};
	let calls = 0;
	const manager = new FsWatcherManager({
		backend,
		useDefaultIgnores: false,
		gitIgnoredRetryInitialMs: 1,
		gitIgnoredRetryMaxMs: 1,
		listGitIgnoredDirs: () => {
			const listing = listings[Math.min(calls, listings.length - 1)];
			calls += 1;
			return (listing ?? failing)();
		},
		findNestedRepoRoots: async () => ({ roots: [], truncated: false }),
	});
	managers.push(manager);
	let overflows = 0;
	const overflowWaiters: { count: number; resolve: () => void }[] = [];
	await manager.subscribe({ absolutePath: rootPath }, (batch) => {
		for (const event of batch.events) {
			if (event.kind !== "overflow") continue;
			overflows += 1;
			for (const waiter of overflowWaiters) {
				if (overflows >= waiter.count) waiter.resolve();
			}
		}
	});
	const untilOverflows = (count: number) =>
		new Promise<void>((resolve) => {
			if (overflows >= count) resolve();
			else overflowWaiters.push({ count, resolve });
		});
	const isPruned = (relativePath: string) =>
		manager.isPathPruned(rootPath, path.join(rootPath, relativePath));
	return { rootPath, manager, attaches, untilOverflows, isPruned };
}

describe("a failed gitignored-dir listing", () => {
	it("prunes generated dirs until a retry gets git's answer", async () => {
		const run = await setup([failing, failing, async () => ["vendor"]]);

		expect(run.attaches[0]).toContain("**/node_modules/**");
		expect(run.isPruned("node_modules/a.js")).toBe(true);

		await run.untilOverflows(2);

		expect(run.attaches).toHaveLength(2);
		expect(run.attaches[1]).not.toContain("**/node_modules/**");
		expect(run.attaches[1]).toContain("vendor/**");
		expect(run.isPruned("node_modules/a.js")).toBe(false);
		expect(run.isPruned("vendor/a.js")).toBe(true);
	});

	it("prunes only generated dirs, as isPathPruned reports", async () => {
		const run = await setup([failing]);

		expect(run.attaches[0]).not.toContain("**/*.tsbuildinfo");
		expect(run.isPruned("tsconfig.tsbuildinfo")).toBe(false);
	});

	it("keeps retrying when a retry fires during root recovery", async () => {
		const rootPath = await fs.realpath(
			await fs.mkdtemp(path.join(os.tmpdir(), "watch-listing-recovery-")),
		);
		tempRoots.push(rootPath);
		const attaches: string[][] = [];
		let deleteRoot: () => void = () => {};
		let recovered = false;
		let resolveReleased: () => void = () => {};
		const released = new Promise<void>((resolve) => {
			resolveReleased = resolve;
		});
		const backend: NativeWatchBackend = {
			name: "fake",
			watchesEachEntry: true,
			subscribe: async (request) => {
				attaches.push(request.ignore);
				if (attaches.length === 1) {
					deleteRoot = () =>
						request.onEvents([{ type: "delete", path: rootPath }]);
				} else if (attaches.length === 2) {
					recovered = true;
					const probe = path.join(rootPath, ".superset-watcher-probe-x");
					setTimeout(
						() => request.onEvents([{ type: "create", path: probe }]),
						20,
					);
				} else {
					resolveReleased();
				}
				return { unsubscribe: async () => {} };
			},
		};
		const manager = new FsWatcherManager({
			backend,
			useDefaultIgnores: false,
			debounceMs: 1,
			recoveryPollMs: 1,
			gitIgnoredRetryInitialMs: 1,
			gitIgnoredRetryMaxMs: 1,
			listGitIgnoredDirs: async () => {
				if (!recovered) throw new Error("git ls-files timed out");
				return ["vendor"];
			},
			findNestedRepoRoots: async () => ({ roots: [], truncated: false }),
		});
		managers.push(manager);
		await manager.subscribe({ absolutePath: rootPath }, () => {});
		deleteRoot();

		await released;

		expect(attaches[1]).toContain("**/node_modules/**");
		expect(attaches[2]).toContain("vendor/**");
		expect(attaches[2]).not.toContain("**/node_modules/**");
	});

	it("ignores a refresh's listing when recovery re-attached meanwhile", async () => {
		const rootPath = await fs.realpath(
			await fs.mkdtemp(path.join(os.tmpdir(), "watch-listing-stale-")),
		);
		tempRoots.push(rootPath);
		const attaches: string[][] = [];
		let deleteRoot: () => void = () => {};
		const backend: NativeWatchBackend = {
			name: "fake",
			subscribe: async (request) => {
				attaches.push(request.ignore);
				if (attaches.length === 1) {
					deleteRoot = () =>
						request.onEvents([{ type: "delete", path: rootPath }]);
				} else {
					const probe = path.join(rootPath, ".superset-watcher-probe-x");
					setTimeout(() => request.onEvents([{ type: "create", path: probe }]));
				}
				return { unsubscribe: async () => {} };
			},
		};
		let resolveStale: (dirs: string[]) => void = () => {};
		const staleListing = new Promise<string[]>((resolve) => {
			resolveStale = resolve;
		});
		const listings = [
			async () => ["node_modules"],
			() => staleListing,
			async () => ["node_modules"],
		];
		let calls = 0;
		const manager = new FsWatcherManager({
			backend,
			useDefaultIgnores: false,
			debounceMs: 1,
			recoveryPollMs: 1,
			listGitIgnoredDirs: () => {
				const listing = listings[Math.min(calls, listings.length - 1)];
				calls += 1;
				return (listing ?? failing)();
			},
			findNestedRepoRoots: async () => ({ roots: [], truncated: false }),
		});
		managers.push(manager);
		let resolveRecovered: () => void = () => {};
		const recovered = new Promise<void>((resolve) => {
			resolveRecovered = resolve;
		});
		await manager.subscribe({ absolutePath: rootPath }, (batch) => {
			for (const event of batch.events) {
				if (event.kind === "create" && event.absolutePath === rootPath) {
					resolveRecovered();
				}
			}
		});

		const refreshing = manager.refreshIgnores(rootPath);
		deleteRoot();
		await recovered;
		resolveStale(["node_modules", "build"]);
		await refreshing;

		expect(
			manager.isPathPruned(rootPath, path.join(rootPath, "build/a.js")),
		).toBe(false);
		expect(attaches).toHaveLength(2);
	});
});
