import type { CacheFiles } from "@/lib/cache-files";
import type { QueryCacheStorage } from "./queryCacheStorage.types";

const DIRECTORY = "query-cache";

export function createFileQueryCacheStorage({
	files,
	legacy,
}: {
	files: CacheFiles;
	legacy: Pick<QueryCacheStorage, "removeItem">;
}): QueryCacheStorage {
	const legacyDropped = new Set<string>();
	// Earlier builds kept the cache in `legacy`, where a big one can no longer
	// be read. Remove it without reading it.
	const dropLegacy = async (key: string) => {
		if (legacyDropped.has(key)) return;
		legacyDropped.add(key);
		await legacy.removeItem(key).catch(() => {});
	};
	const pathOf = (key: string) =>
		`${DIRECTORY}/${encodeURIComponent(key)}.json`;

	return {
		getItem: async (key) => {
			await dropLegacy(key);
			return files.read(pathOf(key));
		},
		setItem: async (key, value) => {
			await dropLegacy(key);
			await files.write(pathOf(key), value);
		},
		removeItem: async (key) => {
			await dropLegacy(key);
			files.remove(pathOf(key));
		},
	};
}
