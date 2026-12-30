import { clearSnapshots, setSnapshotStorage } from "@superset/chat/react";
import { type ChatStore, chatStore } from "@/lib/chat/chatStore";

interface SessionState {
	data: { user: { id: string } } | null;
	error: unknown;
	isPending: boolean;
}

interface SessionSource {
	subscribe: (listener: (state: SessionState) => void) => () => void;
}

/** Gives live chats a place on disk, which follows the signed-in account and is emptied when it leaves. */
export function keepChatsOnDisk(
	session: SessionSource,
	store: ChatStore = chatStore,
): () => void {
	setSnapshotStorage({
		read: (sessionId) => store.read("live", sessionId),
		write: (sessionId, encode) => store.write("live", sessionId, encode),
		remove: (sessionId) => store.remove("live", sessionId),
	});
	return session.subscribe(({ data, error, isPending }) => {
		if (data) return store.openAccount(data.user.id);
		// A first read that failed, as on a start with no network, does not say who is signed in.
		const signedOut = store.hasAccount() || (!isPending && !error);
		if (!signedOut) return;
		clearSnapshots();
		store.signOut();
	});
}
