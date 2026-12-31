import { notRunningSessionId } from "@superset/chat/protocol";
import { rawErrorMessage } from "@superset/i18n/errors";
import { randomUUID } from "expo-crypto";
import { getChatTransport } from "@/lib/chat";
import { isTransportError } from "@/lib/errors";
import type { SendOutcome } from "@/screens/(authenticated)/workspace/[id]/stores/backgroundChatsStore";
import type { PendingPrompt } from "@/screens/(authenticated)/workspace/[id]/stores/pendingPromptsStore";

export async function sendPrompt({
	hostUrl,
	sessionId,
	prompt,
}: {
	hostUrl: string;
	sessionId: string;
	prompt: PendingPrompt;
}): Promise<SendOutcome> {
	try {
		await getChatTransport(hostUrl).prompt({
			commandId: prompt.commandId,
			clientId: randomUUID(),
			sessionId,
			content: prompt.content,
		});
		return "sent";
	} catch (error) {
		if (notRunningSessionId(rawErrorMessage(error)) !== null) return "gone";
		return isTransportError(error) ? "unreachable" : "refused";
	}
}
