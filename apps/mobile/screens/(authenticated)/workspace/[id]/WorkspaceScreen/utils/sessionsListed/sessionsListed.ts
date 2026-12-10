/** An empty list just after a wake is not an answer: the box may not have listed its chats yet. */
export function sessionsListed(list: {
	ready: boolean;
	failed: boolean;
	empty: boolean;
	settling: boolean;
}): boolean {
	return list.ready && !list.failed && !(list.empty && list.settling);
}
