type Chat = { chatSessionId: string; title: string | null };
export type SkippedMoveChat = Chat & { reason: string };

export function groupMoveChats<T extends Chat>(
	prepared: { chats: T[]; skipped: SkippedMoveChat[] },
	refused: { chatSessionId: string; reason: string }[],
) {
	const reasons = new Map(
		refused.map(({ chatSessionId, reason }) => [chatSessionId, reason]),
	);
	const stayed = prepared.skipped.filter(
		({ reason }) => reason !== "not_started",
	);
	const panes: T[] = [];
	const release: string[] = [];
	for (const chat of prepared.chats) {
		const reason = reasons.get(chat.chatSessionId);
		if (reason !== undefined) release.push(chat.chatSessionId);
		// A failed start already has a move record. Its destination pane owns the retry.
		if (reason === undefined || reason === "failed") {
			panes.push(chat);
		} else {
			stayed.push({
				chatSessionId: chat.chatSessionId,
				title: chat.title,
				reason,
			});
		}
	}
	return { stayed, panes, release };
}
