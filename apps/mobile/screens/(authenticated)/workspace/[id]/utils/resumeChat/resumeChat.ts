import type { ChatTransport } from "@superset/chat/client";

/**
 * Starts a finished chat's agent session again. `resumeInPlace` keeps the chat
 * id; without it a new chat session replaces the old one. Resolves to the id.
 */
export async function resumeChat({
	transport,
	workspaceId,
	chat,
	commandId,
	resumeInPlace,
}: {
	transport: Pick<ChatTransport, "closeSession" | "createSession">;
	workspaceId: string;
	chat: { sessionId: string; harness: string; harnessSessionId: string };
	commandId: string;
	resumeInPlace?: () => Promise<{ sessionId: string }>;
}): Promise<string> {
	if (resumeInPlace) return (await resumeInPlace()).sessionId;
	await transport.closeSession({ sessionId: chat.sessionId }).catch(() => {});
	const created = await transport.createSession({
		commandId,
		workspaceId,
		harness: chat.harness,
		resume: {
			harnessSessionId: chat.harnessSessionId,
			replacesSessionId: chat.sessionId,
		},
	});
	return created.sessionId;
}
