export type AgentRunResult =
	| { kind: "terminal"; sessionId: string; label: string }
	| { kind: "chat"; sessionId: string; terminalId: string; label: string };

/** `agents.run` reports a chat it opened as a terminal carrying the chat's id. */
export function fromAgentsRun(output: {
	sessionId: string;
	label: string;
	chatSessionId?: string;
}): AgentRunResult {
	if (output.chatSessionId) {
		return {
			kind: "chat",
			sessionId: output.chatSessionId,
			terminalId: output.sessionId,
			label: output.label,
		};
	}
	return { kind: "terminal", sessionId: output.sessionId, label: output.label };
}
