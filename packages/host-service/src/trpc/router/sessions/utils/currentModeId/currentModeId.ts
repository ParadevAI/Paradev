import type { ChatRuntime } from "@superset/chat-runtime";

export function currentModeId(
	chat: ChatRuntime,
	sessionId: string,
): string | null {
	const state = chat.live.get(sessionId)?.state;
	return state && state.status !== "dead" ? (state.modeId ?? null) : null;
}
