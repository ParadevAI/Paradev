import type { OpenChat } from "../listOpenChats";

/**
 * A host without chat, or one too old to serve it, fails the list and has no
 * chats. A failed list says nothing about a chat already shown, so it keeps
 * the previous rows and reports that the host did not answer.
 */
export async function listChatsOrKeep(
	list: () => Promise<OpenChat[]>,
	previous: OpenChat[],
): Promise<{ chats: OpenChat[]; chatsListed: boolean }> {
	try {
		return { chats: await list(), chatsListed: true };
	} catch {
		return { chats: previous, chatsListed: false };
	}
}
