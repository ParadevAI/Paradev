import type { CacheFiles } from "@/lib/cache-files";

export function memoryCacheFiles(now: () => number = Date.now) {
	const held = new Map<string, { value: string; modifiedAt: number }>();
	const readSync = (path: string) => held.get(path)?.value ?? null;
	const writeSync = (path: string, value: string) => {
		held.set(path, { value, modifiedAt: now() });
	};
	const files: CacheFiles = {
		read: async (path) => readSync(path),
		readSync,
		write: async (path, value, isWanted = () => true) => {
			await Promise.resolve();
			if (isWanted()) writeSync(path, value);
		},
		writeSync,
		remove: (path) => {
			held.delete(path);
		},
		list: (directory) => {
			const entries = new Map<string, number>();
			for (const [path, { modifiedAt }] of held) {
				if (!path.startsWith(`${directory}/`)) continue;
				const [name = ""] = path.slice(directory.length + 1).split("/");
				entries.set(name, modifiedAt);
			}
			return [...entries].map(([name, modifiedAt]) => ({ name, modifiedAt }));
		},
		removeDirectory: (directory) => {
			for (const path of held.keys())
				if (path.startsWith(`${directory}/`)) held.delete(path);
		},
	};
	return { files, paths: () => [...held.keys()] };
}
