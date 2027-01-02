import type { SessionClient } from "@superset/chat/client";
import { useEffect, useMemo } from "react";
import { type ChatHost, createChatSessionClient } from "@/lib/chat";

export function useChatClient({
	sessionId,
	host: { organizationId, machineId },
	hostUrl,
}: {
	sessionId: string;
	host: ChatHost;
	hostUrl: string;
}): SessionClient {
	const client = useMemo(
		() =>
			createChatSessionClient({
				sessionId,
				host: { organizationId, machineId },
				hostUrl,
			}),
		[sessionId, organizationId, machineId, hostUrl],
	);
	useEffect(() => () => client.close(), [client]);
	return client;
}
