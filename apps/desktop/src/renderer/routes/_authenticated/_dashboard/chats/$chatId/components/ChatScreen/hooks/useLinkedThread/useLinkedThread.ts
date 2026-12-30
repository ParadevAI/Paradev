import { useEffect } from "react";
import { MAIN_CONVERSATION } from "../../../../../constants";

interface UseLinkedThreadOptions {
	/** False while the server has no threads. */
	enabled: boolean;
	/** The thread a link led to, or `MAIN_CONVERSATION`. */
	threadId: string | undefined;
	onOpen: (threadId: string) => void;
	onShowMain: () => void;
	/** The linked conversation is in front. */
	onShown?: () => void;
}

/** Brings the conversation that a link or a notification names to the front. */
export function useLinkedThread({
	enabled,
	threadId,
	onOpen,
	onShowMain,
	onShown,
}: UseLinkedThreadOptions) {
	useEffect(() => {
		if (!enabled || !threadId) return;
		if (threadId === MAIN_CONVERSATION) onShowMain();
		else onOpen(threadId);
		onShown?.();
	}, [enabled, threadId, onOpen, onShowMain, onShown]);
}
