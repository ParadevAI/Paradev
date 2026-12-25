export interface BlankChatLaunchAttempt {
	text: string;
	createCommandId: string;
	promptCommandId: string;
	promptClientId: string;
	sessionId?: string;
}

/**
 * Reuses the in-flight attempt's command ids and sessionId when the user resends
 * the same text after a failure, so the host dedupes both createSession and prompt.
 * Different text starts a fresh attempt.
 */
export function blankChatLaunchAttempt(
	previous: BlankChatLaunchAttempt | null,
	text: string,
	mintId: () => string,
): BlankChatLaunchAttempt {
	if (previous && previous.text === text) return previous;
	const promptCommandId = mintId();
	return {
		text,
		createCommandId: mintId(),
		promptCommandId,
		promptClientId: `mobile-launch:${promptCommandId}`,
	};
}

export async function runBlankChatLaunch({
	attemptRef,
	text,
	mintId,
	createSession,
	sendPrompt,
}: {
	attemptRef: { current: BlankChatLaunchAttempt | null };
	text: string;
	mintId: () => string;
	createSession: (commandId: string) => Promise<{ sessionId: string }>;
	sendPrompt: (input: {
		sessionId: string;
		commandId: string;
		clientId: string;
	}) => Promise<unknown>;
}): Promise<string> {
	const attempt = blankChatLaunchAttempt(attemptRef.current, text, mintId);
	attemptRef.current = attempt;
	if (!attempt.sessionId) {
		const created = await createSession(attempt.createCommandId);
		attempt.sessionId = created.sessionId;
	}
	await sendPrompt({
		sessionId: attempt.sessionId,
		commandId: attempt.promptCommandId,
		clientId: attempt.promptClientId,
	});
	attemptRef.current = null;
	return attempt.sessionId;
}
