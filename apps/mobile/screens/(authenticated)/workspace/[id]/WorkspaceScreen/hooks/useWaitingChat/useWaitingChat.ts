import { useState } from "react";
import { waitingChat } from "../../utils/waitingChat";

type WaitingChatState = Parameters<typeof waitingChat>[0];

/** `waitingChat` for the active chat, remembering the chat its live view mounted to send. */
export function useWaitingChat(
	state: Omit<WaitingChatState, "sentFrom"> & { sessionId: string | null },
): ReturnType<typeof waitingChat> {
	const { sessionId, ...rest } = state;
	const [sentFrom, setSentFrom] = useState<string | null>(null);
	const result = waitingChat({
		...rest,
		sentFrom: sentFrom !== null && sentFrom === sessionId,
	});
	if (result.waiting && state.pending && sentFrom !== sessionId)
		setSentFrom(sessionId);
	return result;
}
