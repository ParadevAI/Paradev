import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { getHostTerminalsQueryKey } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { useChatHold } from "../../../../../hooks/useChatHold";
import type { PendingPrompt } from "../../../../../stores/pendingPromptsStore";
import { replaceChat } from "../../../../../utils/replaceChat";
import { useBackgroundDelivery } from "./hooks/useBackgroundDelivery";
import { sendPrompt } from "./utils/sendPrompt";

export function BackgroundChatSession({
	sessionId,
	workspaceId,
	host,
	hostUrl,
	hostReady,
	prompts,
}: {
	sessionId: string;
	workspaceId: string;
	host: { organizationId: string; machineId: string };
	hostUrl: string;
	hostReady?: boolean;
	prompts: PendingPrompt[];
}) {
	const queryClient = useQueryClient();
	const { organizationId, machineId } = host;
	const chatHost = useMemo(
		() => ({ organizationId, machineId }),
		[organizationId, machineId],
	);
	const openReplacement = useCallback(
		(next: string) => {
			replaceChat({ workspaceId, fromSessionId: sessionId, toSessionId: next });
			void queryClient.invalidateQueries({
				queryKey: getHostTerminalsQueryKey(machineId),
			});
		},
		[sessionId, workspaceId, machineId, queryClient],
	);
	const hold = useChatHold({
		sessionId,
		workspaceId,
		host: chatHost,
		hostUrl,
		hostReady,
		onReplaced: openReplacement,
	});
	const send = useCallback(
		(prompt: PendingPrompt) => sendPrompt({ hostUrl, sessionId, prompt }),
		[hostUrl, sessionId],
	);
	useBackgroundDelivery({ sessionId, hold, prompts, send });
	return null;
}
