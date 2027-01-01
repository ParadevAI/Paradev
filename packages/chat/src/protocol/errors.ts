import type { TurnError } from "./envelope";

function isAgentProcessExit(message: string): boolean {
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
		return "session_lost";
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

const PROMPT_NOT_QUEUED = /^prompt .+ is not queued$/;

export function promptNotQueuedMessage(itemId: string): string {
	return `prompt ${itemId} is not queued`;
}

/** Whether a host refused a queue change because the prompt already left the queue. */
export function isPromptNotQueued(message: string | null | undefined): boolean {
	return !!message && PROMPT_NOT_QUEUED.test(message);
}

const AGENT_NOT_FOUND = " was not found, so this chat cannot start.";

export function agentNotFoundMessage(binary: string): string {
	return `${binary}${AGENT_NOT_FOUND}`;
}

/** Whether a host could not run an agent because it is not installed there. */
export function isAgentNotFound(message: string | null | undefined): boolean {
	return !!message && message.includes(AGENT_NOT_FOUND);
}
