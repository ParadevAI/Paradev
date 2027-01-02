import { useState } from "react";
import { usePendingPromptsStore } from "../../../../../stores/pendingPromptsStore";

function heldIds(sessionId: string): string[] {
	const held = usePendingPromptsStore.getState().withScreen[sessionId] ?? [];
	return held.map((prompt) => prompt.commandId);
}

/**
 * True while a request of the sender before `sender` is in flight, so this one
 * sends nothing ahead of it. The sender before is a chat screen that closed,
 * or this screen's connection from before the chat or its box changed.
 */
export function useClosedScreenSend(
	sessionId: string,
	sender: object,
): boolean {
	const [left, setLeft] = useState(() => ({
		sender,
		commandIds: heldIds(sessionId),
	}));
	if (left.sender !== sender)
		setLeft({ sender, commandIds: heldIds(sessionId) });
	return usePendingPromptsStore(
		(state) =>
			left.sender === sender &&
			left.commandIds.length > 0 &&
			(state.withScreen[sessionId] ?? []).some((prompt) =>
				left.commandIds.includes(prompt.commandId),
			),
	);
}
