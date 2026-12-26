import { afterEach, beforeEach, expect, it } from "bun:test";
import {
	closeSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	openSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { removeNextCachesFromBefore } from "./moved-next-caches";

let worktree: string;

beforeEach(() => {
	worktree = mkdtempSync(path.join(tmpdir(), "moved-next-caches-"));
});

afterEach(() => {
	rmSync(worktree, { recursive: true, force: true });
});

function writeNextCache(app: string, distDir = ".next") {
	const devDir = path.join(worktree, app, distDir, "dev");
	const cache = path.join(devDir, "cache", "turbopack");
	mkdirSync(cache, { recursive: true });
	writeFileSync(path.join(cache, "00000001.sst"), "/u/.superset/worktrees/app");
	return { cache, devDir };
}

const afterCreation = () => new Date(Date.now() + 60_000);
const beforeCreation = () => new Date(Date.now() - 60_000);

it("removes caches created before the move, in nested apps too", async () => {
	const root = writeNextCache(".");
	const nested = writeNextCache("apps/web", ".next-verify");

	const removed = await removeNextCachesFromBefore(afterCreation(), worktree, [
		worktree,
	]);

	expect(removed.sort()).toEqual([root.cache, nested.cache].sort());
	expect(existsSync(root.cache)).toBe(false);
	expect(existsSync(nested.cache)).toBe(false);
});

it("keeps a cache created after the move", async () => {
	const { cache } = writeNextCache(".");

	expect(
		await removeNextCachesFromBefore(beforeCreation(), worktree, [worktree]),
	).toEqual([]);
	expect(existsSync(cache)).toBe(true);
});

it("keeps the cache of a dev server that is still running", async () => {
	const { cache, devDir } = writeNextCache(".");
	const lock = path.join(devDir, "lock");
	writeFileSync(lock, "");
	const heldByServer = openSync(lock, "r");
	try {
		await removeNextCachesFromBefore(afterCreation(), worktree, [worktree]);
		expect(existsSync(cache)).toBe(true);
	} finally {
		closeSync(heldByServer);
	}
});

it("keeps a cache that a symlink puts outside the worktree", async () => {
	const { cache, devDir } = writeNextCache("outside");
	const inner = path.join(worktree, "inner");
	mkdirSync(path.join(inner, ".next"), { recursive: true });
	symlinkSync(devDir, path.join(inner, ".next", "dev"));

	expect(
		await removeNextCachesFromBefore(afterCreation(), inner, [inner]),
	).toEqual([]);
	expect(existsSync(cache)).toBe(true);
});

it("finishes a removal that an earlier boot did not", async () => {
	const { cache } = writeNextCache(".");
	const leftover = `${cache}-before-move`;
	renameSync(cache, leftover);

	await removeNextCachesFromBefore(afterCreation(), worktree, [worktree]);

	expect(existsSync(leftover)).toBe(false);
});

it("keeps the cache of a worktree that is a symlink out of the home", async () => {
	const { cache } = writeNextCache("outside");
	const home = path.join(worktree, "home");
	const alias = path.join(home, "alias");
	mkdirSync(home);
	symlinkSync(path.join(worktree, "outside"), alias);

	expect(
		await removeNextCachesFromBefore(afterCreation(), home, [alias]),
	).toEqual([]);
	expect(existsSync(cache)).toBe(true);
});
