import { useState } from "react";
import { usePendingPromptsStore } from "../../../../../stores/pendingPromptsStore";

function heldIds(sessionId: string): string[] {
	const held = usePendingPromptsStore.getState().withScreen[sessionId] ?? [];
	return held.map((prompt) => prompt.commandId);
}

/**
 * True while a request of the chat screen that closed before this one is in
 * flight, so this screen sends nothing ahead of it.
 */
export function useClosedScreenSend(sessionId: string): boolean {
	const [left] = useState(() => heldIds(sessionId));
	return usePendingPromptsStore(
		(state) =>
			left.length > 0 &&
			(state.withScreen[sessionId] ?? []).some((prompt) =>
				left.includes(prompt.commandId),
			),
	);
}
