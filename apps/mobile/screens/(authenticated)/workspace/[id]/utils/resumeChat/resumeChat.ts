import type { ChatTransport } from "@superset/chat/client";

/**
 * Starts a finished chat's agent session again. `resumeInPlace` keeps the chat
 * id when the host can; any new chat session replaces the old one.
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
	resumeInPlace?: () => Promise<{ sessionId: string; notice?: string }>;
}): Promise<{ sessionId: string; notice?: string }> {
	const close = () =>
		transport.closeSession({ sessionId: chat.sessionId }).catch(() => {});
	if (resumeInPlace) {
		const resumed = await resumeInPlace();
		if (resumed.sessionId !== chat.sessionId) await close();
		return resumed;
	}
	await close();
	const created = await transport.createSession({
		commandId,
		workspaceId,
		harness: chat.harness,
		resume: {
			harnessSessionId: chat.harnessSessionId,
			replacesSessionId: chat.sessionId,
		},
	});
	return { sessionId: created.sessionId };
}
