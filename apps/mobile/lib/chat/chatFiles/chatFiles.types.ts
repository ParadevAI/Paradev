/** Files on this device, by path. Synchronous, so a chat's first render can read its own. */
export interface ChatFiles {
	read: (path: string) => string | null;
	/** Replaces the file whole or not at all. */
	write: (path: string, value: string) => void;
	remove: (path: string) => void;
	/** What a directory holds, by name; nothing when it does not exist. */
	list: (directory: string) => { name: string; modifiedAt: number }[];
	removeDirectory: (directory: string) => void;
}
