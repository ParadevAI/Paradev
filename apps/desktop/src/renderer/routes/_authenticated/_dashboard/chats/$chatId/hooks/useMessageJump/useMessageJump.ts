import type { Message } from "@superset/chats-core";
import { useCallback, useEffect, useRef, useState } from "react";

const HIGHLIGHT_MS = 1600;

/** The message a jump leads to: a new object for each jump, so a second jump to the same message shows too. */
export interface MessageHighlight {
	id: string;
}

interface UseMessageJumpOptions {
	/** The chat's loaded messages, oldest first. */
	messages: Message[];
	older: { hasMore: boolean; loading: boolean };
	onLoadOlder: () => void;
	onMissing: () => void;
	highlightMs?: number;
}

/** Scrolls the thread to a message and highlights it, after it loads the older pages up to it. */
export function useMessageJump({
	messages,
	older: { hasMore, loading },
	onLoadOlder,
	onMissing,
	highlightMs = HIGHLIGHT_MS,
}: UseMessageJumpOptions) {
	const [target, setTarget] = useState<MessageHighlight | null>(null);
	const askedFrom = useRef<string | undefined>(undefined);
	const isLoaded =
		target !== null && messages.some((message) => message.id === target.id);
	const oldestId = messages[0]?.id;

	const jumpTo = useCallback((id: string) => {
		askedFrom.current = undefined;
		setTarget({ id });
	}, []);

	useEffect(() => {
		if (!target || !isLoaded) return;
		document
			.querySelector(`[data-message-id="${CSS.escape(target.id)}"]`)
			?.scrollIntoView({ block: "center" });
		const timer = setTimeout(() => setTarget(null), highlightMs);
		return () => clearTimeout(timer);
	}, [target, isLoaded, highlightMs]);

	useEffect(() => {
		if (!target || isLoaded || loading) return;
		if (hasMore && oldestId && askedFrom.current !== oldestId) {
			askedFrom.current = oldestId;
			onLoadOlder();
			return;
		}
		setTarget(null);
		onMissing();
	}, [target, isLoaded, loading, hasMore, oldestId, onLoadOlder, onMissing]);

	return { highlight: isLoaded ? target : null, jumpTo };
}
