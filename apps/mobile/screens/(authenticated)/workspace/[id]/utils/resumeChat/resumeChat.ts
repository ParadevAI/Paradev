import type { ChatTransport } from "@superset/chat/client";

/**
 * Starts a finished chat's agent session again under a new chat session, which
 * replaces the old one. A chat only the agent's own history knows has no old
 * one. A chat that runs by now is left alone. Resolves to the chat session to
 * open.
 */
export async function resumeChat({
	transport,
	workspaceId,
	chat,
	commandId,
}: {
	transport: Pick<
		ChatTransport,
		"closeSession" | "createSession" | "getSession"
	>;
	workspaceId: string;
	chat: {
		sessionId: string | null;
		harness: string;
		harnessSessionId: string;
		/** Which of the host's agent configs lists the chat; a saved chat already has its own. */
		agentConfigId?: string | null;
	};
	commandId: string;
}): Promise<string> {
	const { sessionId, harness, harnessSessionId, agentConfigId } = chat;
	if (sessionId) {
		if ((await transport.getSession({ sessionId })).live) return sessionId;
		await transport.closeSession({ sessionId }).catch(() => {});
	}
	const created = await transport.createSession({
		commandId,
		workspaceId,
		harness,
		...(sessionId
			? { resume: { harnessSessionId, replacesSessionId: sessionId } }
			: {
					agentConfigId: agentConfigId ?? undefined,
					resume: { harnessSessionId },
				}),
	});
	return created.sessionId;
}
