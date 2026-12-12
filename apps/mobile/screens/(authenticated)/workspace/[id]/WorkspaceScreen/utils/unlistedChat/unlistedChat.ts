export interface ChatLiveness {
	live: boolean;
	lastError?: string;
	session: {
		harness: string;
		harnessSessionId: string | null;
		agentConfigId?: string | null;
		closedByUser?: boolean | null;
	} | null;
}

export type UnlistedChat = "none" | "checking" | "open" | "resume" | "ended";

/**
 * A stored cloud chat the box does not list, as the box itself answers for it.
 * A box that restarts closes its chats without a person closing them, and they
 * resume, as desktop's chat pane does. A chat has ended only when the box's own
 * row says a person closed it. A running chat, or one the box has no row for,
 * opens live over its stored copy, as desktop's pane does.
 */
export function unlistedChat(state: {
	cloud: boolean;
	sessionId: string | null;
	listed: boolean;
	storedChat: boolean;
	starting: boolean;
	/** The box's answer for this one chat; undefined while unanswered. */
	check: ChatLiveness | undefined;
}): UnlistedChat {
	if (
		!state.cloud ||
		state.sessionId === null ||
		state.listed ||
		!state.storedChat ||
		state.starting
	) {
		return "none";
	}
	const { check } = state;
	if (check === undefined) return "checking";
	if (!check.session || check.live) return "open";
	return check.session.closedByUser === true ? "ended" : "resume";
}
