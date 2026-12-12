import type { ChatLiveness } from "../unlistedChat";

export const MAX_RESUMES = 3;

export type ChatResume =
	| "none"
	| "checking"
	| "resuming"
	| "stopped"
	| "unresumable";

/**
 * A stopped chat resumes a few times, as desktop's chat pane does, then stops
 * holding prompts and offers Resume. A chat with no agent session to load
 * cannot resume, so it offers only a new chat.
 */
export function chatResume(state: {
	checking: boolean;
	wanted: boolean;
	resumable: boolean;
	failures: number;
}): ChatResume {
	if (state.checking) return "checking";
	if (!state.wanted) return "none";
	if (!state.resumable) return "unresumable";
	return state.failures < MAX_RESUMES ? "resuming" : "stopped";
}

/** Desktop's backoff: the first try at once, then 1 s, 2 s. */
export function resumeDelayMs(failures: number): number {
	return failures === 0 ? 0 : 1_000 * 2 ** (failures - 1);
}

/** A chat whose agent the box no longer runs, and no person closed: desktop's pane resumes it. */
export function stoppedOnBox(check: ChatLiveness | undefined): boolean {
	return !!check?.session && !check.live && check.session.closedByUser !== true;
}

/** A cloud chat resumes only on the box's own answer; a computer host's chat, which is not asked, on its listed row. */
export function resumeWanted(state: {
	cloud: boolean;
	listedClosed: boolean;
	unlistedResume: boolean;
	boxStopped: boolean;
}): boolean {
	return state.cloud
		? state.unlistedResume || state.boxStopped
		: state.listedClosed;
}
