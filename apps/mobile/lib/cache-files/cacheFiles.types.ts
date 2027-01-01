/**
 * Text files in the app's cache directory, by path. The system can remove them
 * at any time. A write that a crash cuts short leaves the old file, the new one
 * or no file, never half of one.
 */
export interface CacheFiles {
	read: (path: string) => Promise<string | null>;
	/** Holds up the thread it is called on: only for what a first render needs. */
	readSync: (path: string) => string | null;
	/** `isWanted` is asked when the text is on disk, before it replaces the file. */
	write: (
		path: string,
		value: string,
		isWanted?: () => boolean,
	) => Promise<void>;
	/** For an app about to be suspended, which may not see a promise settle. */
	writeSync: (path: string, value: string) => void;
	remove: (path: string) => void;
	list: (directory: string) => { name: string; modifiedAt: number }[];
	removeDirectory: (directory: string) => void;
}
