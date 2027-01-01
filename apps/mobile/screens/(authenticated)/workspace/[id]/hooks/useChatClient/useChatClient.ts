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
	/** Null while the workspace has no host. */
	hostUrl: string | null;
}): SessionClient | null {
	const client = useMemo(
		() =>
			hostUrl === null
				? null
				: createChatSessionClient({
						sessionId,
						host: { organizationId, machineId },
						hostUrl,
					}),
		[sessionId, organizationId, machineId, hostUrl],
	);
	useEffect(() => () => client?.close(), [client]);
	return client;
}
