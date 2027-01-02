import { useEffect } from "react";
import type { ChatHold } from "@/screens/(authenticated)/workspace/[id]/hooks/useChatHold";
import {
	type SendOutcome,
	useBackgroundChatsStore,
} from "@/screens/(authenticated)/workspace/[id]/stores/backgroundChatsStore";
import type { PendingPrompt } from "@/screens/(authenticated)/workspace/[id]/stores/pendingPromptsStore";
import { deliverPrompt } from "./utils/deliverPrompt";

export function retryDelayMs(retries: number): number {
	return retries === 0 ? 0 : Math.min(1_000 * 2 ** (retries - 1), 16_000);
}

/**
 * Sends a chat's queued prompts in order, one request at a time, once the box
 * runs the chat. A chat the box does not have, or that stays stopped, gives up.
 */
export function useBackgroundDelivery({
	sessionId,
	hold,
	prompts,
	send,
	delayMs = retryDelayMs,
}: {
	sessionId: string;
	hold: Pick<
		ChatHold,
		"held" | "stopped" | "session" | "checkedAt" | "recheck"
	>;
	prompts: PendingPrompt[];
	send: (prompt: PendingPrompt) => Promise<SendOutcome>;
	delayMs?: (retries: number) => number;
}): void {
	const busy = useBackgroundChatsStore((state) => sessionId in state.sending);
	const recheckAt = useBackgroundChatsStore(
		(state) => state.recheckAt[sessionId],
	);
	const gaveUp = useBackgroundChatsStore((state) => sessionId in state.gaveUp);
	const { recheck } = hold;
	const retries = useBackgroundChatsStore(
		(state) => state.retries[sessionId] ?? 0,
	);
	useEffect(() => {
		if (recheckAt === undefined) return;
		const timer = setTimeout(recheck, delayMs(retries));
		return () => clearTimeout(timer);
	}, [recheckAt, retries, recheck, delayMs]);

	const next = prompts[0];
	const stopped = hold.stopped !== null;
	const absent = hold.session === null;
	const rechecked = recheckAt === undefined || hold.checkedAt > recheckAt;
	const open =
		!gaveUp && !hold.held && !stopped && hold.session != null && rechecked;
	useEffect(() => {
		if (open && next && !busy)
			void deliverPrompt({ sessionId, prompt: next, send });
	}, [open, next, busy, sessionId, send]);

	const lost = !hold.held && (stopped || absent);
	useEffect(() => {
		if (lost) useBackgroundChatsStore.getState().giveUp(sessionId, "blocked");
	}, [lost, sessionId]);
}
