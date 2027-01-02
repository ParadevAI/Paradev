import { steerFields } from "@superset/chat/client";
import { notRunningSessionId } from "@superset/chat/protocol";
import { rawErrorMessage } from "@superset/i18n/errors";
import { randomUUID } from "expo-crypto";
import { getChatTransport } from "@/lib/chat";
import type { SendOutcome } from "@/screens/(authenticated)/workspace/[id]/stores/backgroundChatsStore";
import type { PendingPrompt } from "@/screens/(authenticated)/workspace/[id]/stores/pendingPromptsStore";
import { isUnanswered } from "./utils/isUnanswered";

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
			...steerFields(prompt.steer),
		});
		return "sent";
	} catch (error) {
		if (notRunningSessionId(rawErrorMessage(error)) !== null) return "gone";
		if (isUnanswered(error)) return "unreachable";
		console.warn(
			"[background-send] the host refused the prompt",
			sessionId,
			prompt.commandId,
			rawErrorMessage(error),
		);
		return "refused";
	}
}
