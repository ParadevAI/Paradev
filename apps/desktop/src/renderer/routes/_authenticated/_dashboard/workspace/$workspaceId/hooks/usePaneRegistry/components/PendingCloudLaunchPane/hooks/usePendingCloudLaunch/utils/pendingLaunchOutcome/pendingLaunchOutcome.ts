export type PendingLaunchOutcome =
	| { kind: "terminal" }
	| { kind: "chat"; sessionId: string }
	| { kind: "drop" }
	| { kind: "failed" }
	| { kind: "wait"; untilMs: number | null };

/**
 * What a pending cloud terminal launch pane becomes: the terminal its launch
 * started under the promised id, the chat it became, or a failure once it can
 * no longer arrive.
 */
export function pendingLaunchOutcome({
	terminalId,
	terminalListed,
	terminalBinding,
	sinceMs,
	readyAtMs,
	workspaceFailed,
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
	/** When the workspace row stopped provisioning; null while it provisions. */
	readyAtMs: number | null;
	/** The workspace row left provisioning for a status that is not live. */
	workspaceFailed: boolean;
	answeredAtMs: number | null;
	nowMs: number;
	timeoutMs: number;
	noAnswerTimeoutMs: number;
}): PendingLaunchOutcome {
	if (!terminalId) return { kind: "drop" };
	if (terminalBinding?.chatSessionId)
		return { kind: "chat", sessionId: terminalBinding.chatSessionId };
	if (terminalListed || terminalBinding) return { kind: "terminal" };
	if (workspaceFailed) return { kind: "failed" };
	if (answeredAtMs === null && readyAtMs === null)
		return { kind: "wait", untilMs: null };
	const untilMs =
		answeredAtMs === null
			? (readyAtMs ?? sinceMs) + noAnswerTimeoutMs
			: Math.max(sinceMs, answeredAtMs) + timeoutMs;
	return nowMs >= untilMs ? { kind: "failed" } : { kind: "wait", untilMs };
}
