import type { TurnError } from "./envelope";

export function isAgentProcessExit(message: string): boolean {
	return /^(?:Internal error: )?The (?:[\w.-]+ )*Agent process exited unexpectedly\b/i.test(
		message,
	);
}

export function sessionFailureKind(error: TurnError | undefined) {
	if (error?.kind === "session_lost" || error?.kind === "crashed")
		return error.kind;
	if (
		error &&
		(!error.kind || error.kind === "unknown") &&
		isAgentProcessExit(error.message)
	)
		return "crashed";
	return undefined;
}

const SESSION_NOT_RUNNING = /^chat session (.+) is not running$/;

export function sessionNotRunningMessage(sessionId: string): string {
	return `chat session ${sessionId} is not running`;
}

/** The chat a host refused because it has no agent running for it, or null for any other error. */
export function notRunningSessionId(
	message: string | null | undefined,
): string | null {
	return (message && SESSION_NOT_RUNNING.exec(message)?.[1]) || null;
}
