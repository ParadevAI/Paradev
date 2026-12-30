import type { Dirent } from "node:fs";
import { lstat, opendir } from "node:fs/promises";
import { dirname, join } from "node:path";

// Git walks in directory order but emits no removal progress. Sample a
// bounded window in that order so a surviving first file cannot hide all
// the work below it. No second tree walk or recursive watcher (#6887).
const SAMPLE_LEAVES = 16;

export async function sampleRemoval(
	root: string,
	previous: Set<string>,
	openDirectory: (path: string) => Promise<AsyncIterable<Dirent>> = opendir,
) {
	const entries = new Set<string>();
	const directories = new Set<string>();
	let progressed = false;
	let remaining = SAMPLE_LEAVES;

	async function visit(path: string) {
		const before = remaining;
		try {
			if (!(await lstat(path)).isDirectory()) return;
			const dir = await openDirectory(path);
			directories.add(path);
			// Close the iterator before descending. Workers share the host's
			// file descriptors, so even one deep path can exhaust them.
			const children: Dirent[] = [];
			for await (const entry of dir) {
				children.push(entry);
				if (children.length === remaining) break;
			}
			for (const entry of children) {
				const child = join(path, entry.name);
				entries.add(child);
				if (entry.isDirectory()) await visit(child);
				else remaining--;
				if (!remaining) break;
			}
		} catch (err) {
			// Git can unlink a directory between reading its entry and
			// opening it. An absent root or a permission error proves nothing.
			if (path !== root && (err as NodeJS.ErrnoException).code === "ENOENT") {
				progressed = true;
			}
		} finally {
			// Count leaves (including empty or unreadable directories) so
			// unchanged ancestors cannot consume the sample in a deep tree.
			if (before === remaining) remaining--;
		}
	}

	await visit(root);
	for (const path of previous) {
		if (progressed) break;
		// Order can change. Confirm absence only under a directory we
		// visited this time, never down a stale path replaced by a link.
		if (entries.has(path) || !directories.has(dirname(path))) continue;
		try {
			await lstat(path);
		} catch (err) {
			progressed = (err as NodeJS.ErrnoException).code === "ENOENT";
		}
	}
	return { entries, progressed };
}

export function monitorWorktreeRemoval(root: string, onProgress: () => void) {
	let previous = new Set<string>();
	let stopped = false;
	const sample = async () => {
		const { entries, progressed } = await sampleRemoval(root, previous);
		if (stopped) return;
		previous = entries;
		if (progressed) onProgress();
		timer = setTimeout(sample, 15_000);
	};
	let timer = setTimeout(sample, 15_000);
	return () => {
		stopped = true;
		clearTimeout(timer);
	};
}
