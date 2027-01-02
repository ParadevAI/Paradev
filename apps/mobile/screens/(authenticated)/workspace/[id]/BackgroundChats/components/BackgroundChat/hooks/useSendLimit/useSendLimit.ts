import { useEffect } from "react";
import { useBackgroundChatsStore } from "../../../../../stores/backgroundChatsStore";

export const SEND_LIMIT_MS = 5 * 60_000;

/** A chat with no screen gives up at once when its workspace cannot take prompts, else when it has waited `limitMs` since its screen closed. */
export function useSendLimit({
	sessionId,
	leftAt,
	refused,
	limitMs = SEND_LIMIT_MS,
}: {
	sessionId: string;
	leftAt: number;
	refused: boolean;
	limitMs?: number;
}): void {
	useEffect(() => {
		const { giveUp } = useBackgroundChatsStore.getState();
		if (refused) {
			giveUp(sessionId, "blocked");
			return;
		}
		const timer = setTimeout(
			() => giveUp(sessionId, "timeout"),
			Math.max(0, leftAt + limitMs - Date.now()),
		);
		return () => clearTimeout(timer);
	}, [refused, sessionId, leftAt, limitMs]);
}
