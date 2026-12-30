import { Directory, File, Paths } from "expo-file-system";
import type { ChatFiles } from "./chatFiles.types";

const fileAt = (path: string) => new File(Paths.cache, path);
const directoryAt = (path: string) => new Directory(Paths.cache, path);

export const chatFiles: ChatFiles = {
	read: (path) => {
		const file = fileAt(path);
		return file.exists ? file.textSync() : null;
	},
	write: (path, value) => {
		const file = fileAt(path);
		file.parentDirectory.create({ intermediates: true, idempotent: true });
		const partial = fileAt(`${path}.part`);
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
		return directory.list().map((entry) => ({
			name: entry.name,
			modifiedAt: entry instanceof File ? (entry.lastModified ?? 0) : 0,
		}));
	},
	removeDirectory: (path) => {
		const directory = directoryAt(path);
		if (directory.exists) directory.delete();
	},
};
