import { type ChatFiles, chatFiles } from "../chatFiles";

/** `live` is what the host sent, `stored` the API's copy of a cloud chat. */
export type ChatCopyKind = "live" | "stored";

/** The text to keep, or null to keep nothing of the chat. */
type Encode = () => string | null;

const ROOT = "chat-copies";
const MAX_CHATS_PER_KIND = 20;
const SAVE_DELAY_MS = 2_000;

/**
 * The signed-in account's chats on this device, one file each. Nothing is read
 * or written with no account open.
 */
export function createChatStore(
	files: ChatFiles,
	defer: (run: () => void) => void,
) {
	let account: { id: string; directory: string } | null = null;
	const pending = new Map<string, { directory: string; encode: Encode }>();

	const pathOf = (directory: string, chatId: string) =>
		`${directory}/${encodeURIComponent(chatId)}.json`;

	const save = (path: string) => {
		const job = pending.get(path);
		if (!job) return;
		pending.delete(path);
		try {
			const text = job.encode();
			if (text === null) return files.remove(path);
			files.write(path, text);
			files
				.list(job.directory)
				.sort((a, b) => b.modifiedAt - a.modifiedAt)
				.slice(MAX_CHATS_PER_KIND)
				.forEach(({ name }) => {
					files.remove(`${job.directory}/${name}`);
				});
		} catch (error) {
			console.warn("[chat-store] Could not save a chat:", error);
		}
	};

	const flush = () => {
		for (const path of [...pending.keys()]) save(path);
	};

	const write = (kind: ChatCopyKind, chatId: string, encode: Encode) => {
		if (!account) return;
		const directory = `${account.directory}/${kind}`;
		if (pending.size === 0) defer(flush);
		pending.set(pathOf(directory, chatId), { directory, encode });
	};

	return {
		hasAccount: () => account !== null,

		/** Removes what any other account left behind. */
		openAccount(id: string) {
			if (account?.id === id) return;
			pending.clear();
			const name = encodeURIComponent(id);
			account = { id, directory: `${ROOT}/${name}` };
			for (const entry of files.list(ROOT)) {
				if (entry.name !== name) files.removeDirectory(`${ROOT}/${entry.name}`);
			}
		},

		signOut() {
			pending.clear();
			account = null;
			files.removeDirectory(ROOT);
		},

		read(kind: ChatCopyKind, chatId: string): string | null {
			if (!account) return null;
			const path = pathOf(`${account.directory}/${kind}`, chatId);
			save(path);
			try {
				return files.read(path);
			} catch {
				return null;
			}
		},

		write,

		/** Writes only while the account open now stays open, for an answer that can land after sign-out. */
		writer(kind: ChatCopyKind) {
			const owner = account;
			return (chatId: string, encode: Encode) => {
				if (owner !== null && owner === account) write(kind, chatId, encode);
			};
		},

		remove(kind: ChatCopyKind, chatId: string) {
			if (!account) return;
			const path = pathOf(`${account.directory}/${kind}`, chatId);
			pending.delete(path);
			files.remove(path);
		},

		/** Saves now what waits to be saved. */
		flush,
	};
}

export type ChatStore = ReturnType<typeof createChatStore>;

export const chatStore = createChatStore(chatFiles, (run) => {
	setTimeout(run, SAVE_DELAY_MS);
});
