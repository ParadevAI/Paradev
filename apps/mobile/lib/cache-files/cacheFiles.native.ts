import { Directory, File, Paths } from "expo-file-system";
import type { CacheFiles } from "./cacheFiles.types";

const PARTIAL_SUFFIX = ".part";

const fileAt = (path: string) => new File(Paths.cache, path);
const directoryAt = (path: string) => new Directory(Paths.cache, path);

const directoriesInUse = new Set<string>();
let partialCount = 0;

/** Partial files from before this app start belong to writes that never finished. */
function removeOldPartials(directory: Directory): void {
	if (directoriesInUse.has(directory.uri)) return;
	directoriesInUse.add(directory.uri);
	for (const entry of directory.list()) {
		if (entry instanceof File && entry.name.endsWith(PARTIAL_SUFFIX))
			entry.delete();
	}
}

/** Each write has its own, so a synchronous one can overtake one still under way. */
function partialOf(file: File): File {
	const directory = file.parentDirectory;
	directory.create({ intermediates: true, idempotent: true });
	removeOldPartials(directory);
	partialCount += 1;
	return new File(directory, `${file.name}.${partialCount}${PARTIAL_SUFFIX}`);
}

export const cacheFiles: CacheFiles = {
	read: async (path) => {
		const file = fileAt(path);
		return file.exists ? file.text() : null;
	},
	readSync: (path) => {
		const file = fileAt(path);
		return file.exists ? file.textSync() : null;
	},
	write: async (path, value, isWanted = () => true) => {
		const file = fileAt(path);
		const partial = partialOf(file);
		await partial.write(value);
		if (isWanted()) partial.moveSync(file, { overwrite: true });
		else if (partial.exists) partial.delete();
	},
	writeSync: (path, value) => {
		const file = fileAt(path);
		const partial = partialOf(file);
		partial.writeSync(value);
		partial.moveSync(file, { overwrite: true });
	},
	remove: (path) => {
		const file = fileAt(path);
		if (file.exists) file.delete();
	},
	list: (path) => {
		const directory = directoryAt(path);
		if (!directory.exists) return [];
		return directory
			.list()
			.filter(({ name }) => !name.endsWith(PARTIAL_SUFFIX))
			.map((entry) => ({
				name: entry.name,
				modifiedAt: entry instanceof File ? (entry.lastModified ?? 0) : 0,
			}));
	},
	removeDirectory: (path) => {
		const directory = directoryAt(path);
		if (directory.exists) directory.delete();
	},
};
