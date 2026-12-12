import type { ChatResume } from "../chatResume";

export type StoredChatNotice =
	| "ended"
	| "stopped"
	| "stopped-unresumable"
	| "unreachable"
	| null;

/** The notice pinned over a stored chat; the chat's own state wins over the box being unreachable. */
export function storedChatNotice(state: {
	ended: boolean;
	resume: ChatResume;
	unreachable: boolean;
}): StoredChatNotice {
	if (state.ended) return "ended";
	if (state.resume === "stopped") return "stopped";
	if (state.resume === "unresumable") return "stopped-unresumable";
	if (state.unreachable) return "unreachable";
	return null;
}
