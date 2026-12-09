import { readChatTerminalText } from "@superset/shared/chat-session-text";
import type { HostClient as HostServiceClient } from "../context";

export function readChatTerminal(
	client: HostServiceClient,
	ref: { workspaceId: string; terminalId: string },
	maxLines?: number,
) {
	return readChatTerminalText({
		terminalId: ref.terminalId,
		maxLines,
		listBindings: () =>
			client.terminalAgents.listByWorkspace.query({
				workspaceId: ref.workspaceId,
			}),
		readSession: (sessionId, limit) =>
			client.sessions.read.query({
				workspaceId: ref.workspaceId,
				sessionId,
				limit,
			}),
	});
}
