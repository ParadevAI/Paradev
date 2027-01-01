import type { CacheFiles } from "./cacheFiles.types";

/** No files here: what is written is not kept. */
export const cacheFiles: CacheFiles = {
	read: async () => null,
	readSync: () => null,
	write: async () => {},
	writeSync: () => {},
	remove: () => {},
	list: () => [],
	removeDirectory: () => {},
};
