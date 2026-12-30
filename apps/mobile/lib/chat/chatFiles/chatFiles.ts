import type { ChatFiles } from "./chatFiles.types";

/** No files here: chats are kept in memory only. */
export const chatFiles: ChatFiles = {
	read: () => null,
	write: () => {},
	remove: () => {},
	list: () => [],
	removeDirectory: () => {},
};
