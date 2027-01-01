import { type CacheFiles, cacheFiles } from "@/lib/cache-files";

/** `live` is what the host sent, `stored` the API's copy of a cloud chat. */
type ChatCopyKind = "live" | "stored";

/** The text to keep, or null to keep nothing of the chat. */
type Encode = () => string | null;

/** Two saves of a chat with the same version have the same content; null when that is not known. */
type Version = string | null;

interface Save {
	directory: string;
	version: Version;
	encode: Encode;
}

const ROOT = "chat-copies";
const KINDS: readonly ChatCopyKind[] = ["live", "stored"];

/** With encodeSnapshot's cap of 200,000 characters a chat, both kinds together stay near 8 MB. */
const MAX_CHATS_PER_KIND = 20;

/** Older than this, a chat is more likely gone or changed than worth its place. */
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

/** Past the work of an opening screen, and one save for a chat closed and opened again. */
const SAVE_DELAY_MS = 2_000;

/** A chat that is not kept is loaded again, so a disk error stops nothing. */
function warnOf(error: unknown): void {
	console.warn("[chat-store] Could not use the disk:", error);
}

function guarded(run: () => void): void {
	try {
		run();
	} catch (error) {
		warnOf(error);
	}
}

/**
 * The signed-in account's chats on this device, one file each. Nothing is read
 * or written with no account open.
 */
export function createChatStore(
	files: CacheFiles,
	defer: (run: () => Promise<void>) => void,
	now: () => number = Date.now,
) {
	let account: { id: string; directory: string } | null = null;
	let scheduled = false;
	const waiting = new Map<string, Save>();
	const savedVersions = new Map<string, string>();

	const pathOf = (directory: string, chatId: string) =>
		`${directory}/${encodeURIComponent(chatId)}.json`;

	const prune = (directory: string) => {
		const oldest = now() - MAX_AGE_MS;
		files
			.list(directory)
			.sort((a, b) => b.modifiedAt - a.modifiedAt)
			.forEach(({ name, modifiedAt }, index) => {
				if (index < MAX_CHATS_PER_KIND && modifiedAt >= oldest) return;
				const path = `${directory}/${name}`;
				files.remove(path);
				savedVersions.delete(path);
			});
	};

	const settle = (path: string, { version, directory }: Save) => {
		waiting.delete(path);
		if (version === null) savedVersions.delete(path);
		else savedVersions.set(path, version);
		prune(directory);
	};

	const saveWaiting = async () => {
		for (const [path, save] of [...waiting]) {
			const isLatest = () => waiting.get(path) === save;
			if (!isLatest()) continue;
			try {
				const text = save.encode();
				if (text === null) files.remove(path);
				else await files.write(path, text, isLatest);
				if (isLatest()) settle(path, save);
			} catch (error) {
				if (isLatest()) waiting.delete(path);
				warnOf(error);
			}
		}
		scheduled = false;
		if (waiting.size > 0) schedule();
	};

	const schedule = () => {
		if (scheduled) return;
		scheduled = true;
		defer(saveWaiting);
	};

	const write = (
		kind: ChatCopyKind,
		chatId: string,
		version: Version,
		encode: Encode,
	) => {
		if (!account) return;
		const directory = `${account.directory}/${kind}`;
		const path = pathOf(directory, chatId);
		const waits = waiting.get(path);
		const latest = waits ? waits.version : savedVersions.get(path);
		if (version !== null && version === latest) return;
		waiting.set(path, { directory, version, encode });
		schedule();
	};

	const forgetSaves = () => {
		waiting.clear();
		savedVersions.clear();
	};

	return {
		hasAccount: () => account !== null,

		/** Removes what any other account left behind. */
		openAccount(id: string) {
			if (account?.id === id) return;
			forgetSaves();
			const name = encodeURIComponent(id);
			const directory = `${ROOT}/${name}`;
			account = { id, directory };
			guarded(() => {
				for (const entry of files.list(ROOT)) {
					if (entry.name !== name)
						files.removeDirectory(`${ROOT}/${entry.name}`);
				}
			});
			defer(async () => {
				for (const kind of KINDS) guarded(() => prune(`${directory}/${kind}`));
			});
		},

		signOut() {
			forgetSaves();
			account = null;
			guarded(() => files.removeDirectory(ROOT));
		},

		/** What is on disk now: a save that still waits is not in it. */
		read(kind: ChatCopyKind, chatId: string): string | null {
			if (!account) return null;
			try {
				return files.readSync(pathOf(`${account.directory}/${kind}`, chatId));
			} catch (error) {
				warnOf(error);
				return null;
			}
		},

		write,

		/** Writes only while the account open now stays open, for an answer that can land after sign-out. */
		writer(kind: ChatCopyKind) {
			const owner = account;
			return (chatId: string, version: Version, encode: Encode) => {
				if (owner !== null && owner === account)
					write(kind, chatId, version, encode);
			};
		},

		remove(kind: ChatCopyKind, chatId: string) {
			if (!account) return;
			const path = pathOf(`${account.directory}/${kind}`, chatId);
			waiting.delete(path);
			savedVersions.delete(path);
			guarded(() => files.remove(path));
		},

		/** Saves what waits before it returns, for an app that goes to the background. */
		flush() {
			for (const [path, save] of [...waiting]) {
				guarded(() => {
					waiting.delete(path);
					const text = save.encode();
					if (text === null) files.remove(path);
					else files.writeSync(path, text);
					settle(path, save);
				});
			}
		},
	};
}

export type ChatStore = ReturnType<typeof createChatStore>;

export const chatStore = createChatStore(cacheFiles, (run) => {
	setTimeout(run, SAVE_DELAY_MS);
});
