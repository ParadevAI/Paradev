import { chatSessionLines } from "@superset/shared/chat-session-text";
import type { HostServiceClient } from "./host-target";

const CHAT_READ_EVENTS = 200;

/**
 * A chat agent has a terminal id but no PTY screen. Its journal, as text, is
 * what `terminals read` shows for it. Null when the terminal is not a chat.
 */
export async function readChatTerminal(
	client: HostServiceClient,
	ref: { workspaceId: string; terminalId: string },
	maxLines?: number,
): Promise<{
	terminalId: string;
	chatSessionId: string;
	text: string;
} | null> {
	const bindings = await client.terminalAgents.listByWorkspace
		.query({ workspaceId: ref.workspaceId })
		.catch(() => []);
	const chatSessionId = bindings.find(
		(binding) => binding.terminalId === ref.terminalId,
	)?.chatSessionId;
	if (!chatSessionId) return null;

	const page = await client.sessions.read.query({
		workspaceId: ref.workspaceId,
		sessionId: chatSessionId,
		limit: CHAT_READ_EVENTS,
	});
	const lines = page.ok ? chatSessionLines(page.envelopes) : [];
	return {
		terminalId: ref.terminalId,
		chatSessionId,
		text: (maxLines ? lines.slice(-maxLines) : lines).join("\n"),
	};
}
