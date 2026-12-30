import { clearSnapshots, setSnapshotStorage } from "@superset/chat/react";
import { type ChatStore, chatStore, forgetChats } from "@/lib/chat-store";

interface SessionState {
	data: { user: { id: string } } | null;
	error: unknown;
	isPending: boolean;
}

interface SessionSource {
	subscribe: (listener: (state: SessionState) => void) => () => void;
}

/**
 * Gives live chats a place on disk, which follows the signed-in account. The
 * sign-out actions empty it themselves; this also covers a session that ends
 * on its own.
 */
export function keepChatsOnDisk(
	session: SessionSource,
	store: ChatStore = chatStore,
): () => void {
	setSnapshotStorage({
		read: (sessionId) => store.read("live", sessionId),
		write: (sessionId, version, encode) =>
			store.write("live", sessionId, version, encode),
		remove: (sessionId) => store.remove("live", sessionId),
	});
	return session.subscribe(({ data, error, isPending }) => {
		if (data) {
			// A chat still on screen at sign-out goes back to memory when it closes.
			if (!store.hasAccount()) clearSnapshots();
			return store.openAccount(data.user.id);
		}
		// A first read that failed, as on a start with no network, does not say who is signed in.
		const signedOut = store.hasAccount() || (!isPending && !error);
		if (signedOut) forgetChats(store);
	});
}
