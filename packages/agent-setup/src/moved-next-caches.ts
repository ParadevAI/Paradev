import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const MAX_APP_DEPTH = 3;

/**
 * Turbopack's dev cache stores absolute paths. Next 16.1 and 16.2 fail to
 * resolve CSS imports from a cache built before a move, and each retry leaks a
 * Node process until the machine runs out of memory.
 */
export async function removeNextCachesFromBefore(
	movedAt: Date,
	homeDir: string,
	worktreePaths: ReadonlyArray<string>,
): Promise<string[]> {
	const removed: string[] = [];
	for (const worktreePath of worktreePaths) {
		for (const devDir of await findNextDevDirs(worktreePath, MAX_APP_DEPTH)) {
			const cache = path.join(devDir, "cache", "turbopack");
			const aside = `${cache}-before-move`;
			for (const dir of [aside, cache]) {
				try {
					if (!(await wasCreatedBefore(dir, movedAt))) continue;
					if (await isReachedThroughSymlink(dir, homeDir)) continue;
					if (await isOpen(path.join(devDir, "lock"))) continue;
					if (dir === cache) await fs.rename(cache, aside);
					await fs.rm(aside, { recursive: true, force: true });
					removed.push(dir);
				} catch (error) {
					console.warn(`[moved-next-caches] Could not remove ${dir}:`, error);
				}
			}
		}
	}
	return removed;
}

async function findNextDevDirs(dir: string, depth: number): Promise<string[]> {
	const entries = await fs
		.readdir(dir, { withFileTypes: true })
		.catch(() => []);
	const found: string[] = [];
	for (const entry of entries) {
		if (!entry.isDirectory()) continue;
		const child = path.join(dir, entry.name);
		if (entry.name.startsWith(".next")) {
			found.push(path.join(child, "dev"));
		} else if (
			depth > 0 &&
			!entry.name.startsWith(".") &&
			entry.name !== "node_modules"
		) {
			found.push(...(await findNextDevDirs(child, depth - 1)));
		}
	}
	return found;
}

async function wasCreatedBefore(dir: string, date: Date): Promise<boolean> {
	const stat = await fs.lstat(dir).catch(() => null);
	const isBirthtimeKnown = stat !== null && stat.birthtimeMs > 0;
	return (
		isBirthtimeKnown && stat.isDirectory() && stat.birthtimeMs < date.getTime()
	);
}

async function isReachedThroughSymlink(
	dir: string,
	root: string,
): Promise<boolean> {
	const expected = path.join(await fs.realpath(root), path.relative(root, dir));
	return (await fs.realpath(dir)) !== expected;
}

async function isOpen(file: string): Promise<boolean> {
	const exists = await fs.stat(file).then(
		() => true,
		() => false,
	);
	if (!exists) return false;
	try {
		await execFileAsync("lsof", ["-t", "--", file]);
		return true;
	} catch (error) {
		const foundNoProcess = (error as { code?: unknown }).code === 1;
		return !foundNoProcess;
	}
}
