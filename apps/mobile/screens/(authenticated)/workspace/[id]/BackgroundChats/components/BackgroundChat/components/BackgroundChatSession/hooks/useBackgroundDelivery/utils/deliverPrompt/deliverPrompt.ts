import {
	type SendOutcome,
	useBackgroundChatsStore,
} from "@/screens/(authenticated)/workspace/[id]/stores/backgroundChatsStore";
import {
	type PendingPrompt,
	usePendingPromptsStore,
} from "@/screens/(authenticated)/workspace/[id]/stores/pendingPromptsStore";

/**
 * One request at a time for a chat. The prompt stays queued, and so saved,
 * until the box takes it.
 */
export async function deliverPrompt({
	sessionId,
	prompt,
	send,
}: {
	sessionId: string;
	prompt: PendingPrompt;
	send: (prompt: PendingPrompt) => Promise<SendOutcome>;
}): Promise<void> {
	if (sessionId in useBackgroundChatsStore.getState().sending) return;
	useBackgroundChatsStore.getState().began(sessionId);
	const outcome = await send(prompt).catch((error): SendOutcome => {
		console.warn("[background-send] send failed", sessionId, error);
		return "refused";
	});
	if (outcome === "sent")
		usePendingPromptsStore.getState().removeSent(prompt.commandId);
	useBackgroundChatsStore.getState().ended(sessionId, outcome);
}
