import { useLingui } from "@lingui/react/macro";
import type { ChatTransport } from "@superset/chat/client";
import type { UserMessage } from "@superset/chat/protocol";
import { rawErrorMessage } from "@superset/i18n/errors";
import { randomUUID } from "expo-crypto";
import { Alert } from "react-native";
import { useWorkspaceHost } from "@/hooks/useWorkspaceHost";
import { getChatTransport } from "@/lib/chat";
import { errorCopy } from "@/lib/errors";
import { hostServiceUrl } from "@/lib/host-service/client";
import { editedPromptContent } from "../../utils/editedPromptContent";

const ALREADY_GONE = /is not queued$/;

/** Changes to a chat's queue that the open chat does not publish. Each resolves to whether it worked; the user was told why not. */
export function useQueueEdits({
	workspaceId,
	sessionId,
}: {
	workspaceId: string | null;
	sessionId: string | null;
}) {
	const { t } = useLingui();
	const { host } = useWorkspaceHost(workspaceId);

	const run = async (
		action: (transport: ChatTransport, sessionId: string) => Promise<void>,
	): Promise<boolean> => {
		try {
			if (!host || !sessionId)
				throw new Error(
					t({ message: "Could not reach this workspace's machine" }),
				);
			await action(
				getChatTransport(hostServiceUrl(host.organizationId, host.machineId)),
				sessionId,
			);
			return true;
		} catch (error) {
			Alert.alert(
				t({ message: "Couldn't update the queue" }),
				errorCopy(error),
			);
			return false;
		}
	};

	return {
		update: (prompt: UserMessage, text: string) =>
			run(async (transport, sessionId) => {
				await transport.updateQueuedPrompt({
					commandId: randomUUID(),
					sessionId,
					itemId: prompt.id,
					content: editedPromptContent(prompt.content, text),
				});
			}),
		clear: (prompts: readonly UserMessage[]) =>
			run(async (transport, sessionId) => {
				const results = await Promise.allSettled(
					prompts.map((prompt) =>
						transport.removeQueuedPrompt({
							commandId: randomUUID(),
							sessionId,
							itemId: prompt.id,
						}),
					),
				);
				const failed = results.find(
					(result): result is PromiseRejectedResult =>
						result.status === "rejected" &&
						!ALREADY_GONE.test(rawErrorMessage(result.reason)),
				);
				if (failed) throw failed.reason;
			}),
	};
}
