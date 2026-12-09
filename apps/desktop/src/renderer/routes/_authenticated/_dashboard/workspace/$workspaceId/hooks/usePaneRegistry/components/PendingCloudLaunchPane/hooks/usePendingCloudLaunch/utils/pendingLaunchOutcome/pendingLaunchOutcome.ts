export type PendingLaunchOutcome =
	| { kind: "terminal" }
	| { kind: "chat"; sessionId: string }
	| { kind: "drop" }
	| { kind: "wait"; untilMs: number };

/**
 * What a pending cloud terminal launch pane becomes: the terminal its launch
 * started under the promised id, the chat it became, or nothing once it can
 * no longer arrive.
 */
export function pendingLaunchOutcome({
	terminalId,
	terminalListed,
	terminalBinding,
	sinceMs,
	answeredAtMs,
	nowMs,
	timeoutMs,
	noAnswerTimeoutMs,
}: {
	terminalId: string | undefined;
	/** `terminalId` is in the host's terminal list. */
	terminalListed: boolean;
	/** The agent binding on `terminalId`, live or ended. */
	terminalBinding: { chatSessionId?: string | null } | undefined;
	sinceMs: number;
	answeredAtMs: number | null;
	nowMs: number;
	timeoutMs: number;
	noAnswerTimeoutMs: number;
}): PendingLaunchOutcome {
	if (!terminalId) return { kind: "drop" };
	if (terminalBinding?.chatSessionId)
		return { kind: "chat", sessionId: terminalBinding.chatSessionId };
	if (terminalListed || terminalBinding) return { kind: "terminal" };
	const untilMs =
		answeredAtMs === null
			? sinceMs + noAnswerTimeoutMs
			: Math.max(sinceMs, answeredAtMs) + timeoutMs;
	return nowMs >= untilMs ? { kind: "drop" } : { kind: "wait", untilMs };
}
