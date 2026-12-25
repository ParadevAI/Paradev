export interface BlankChatLaunchRequest {
	hostUrl: string;
	workspaceId: string;
	harness: string;
	agentConfigId?: string;
	modelId?: string;
	effortId?: string;
	modeId?: string;
	text: string;
}

export interface BlankChatLaunchAttempt {
	request: BlankChatLaunchRequest;
	createCommandId: string;
	promptCommandId: string;
	promptClientId: string;
	sessionId?: string;
}

function sameLaunchRequest(
	a: BlankChatLaunchRequest,
	b: BlankChatLaunchRequest,
): boolean {
	return (
		a.hostUrl === b.hostUrl &&
		a.workspaceId === b.workspaceId &&
		a.harness === b.harness &&
		a.agentConfigId === b.agentConfigId &&
		a.modelId === b.modelId &&
		a.effortId === b.effortId &&
		a.modeId === b.modeId &&
		a.text === b.text
	);
}

/**
 * Reuses the in-flight attempt's command ids and sessionId when the user resends
 * the exact same launch request after a failure, so the host dedupes both
 * createSession and prompt. Any change to target, settings, or text starts fresh.
 */
export function blankChatLaunchAttempt(
	previous: BlankChatLaunchAttempt | null,
	request: BlankChatLaunchRequest,
	mintId: () => string,
): BlankChatLaunchAttempt {
	if (previous && sameLaunchRequest(previous.request, request)) return previous;
	const promptCommandId = mintId();
	return {
		request,
		createCommandId: mintId(),
		promptCommandId,
		promptClientId: `mobile-launch:${promptCommandId}`,
	};
}

export async function runBlankChatLaunch({
	attemptRef,
	request,
	mintId,
	createSession,
	sendPrompt,
}: {
	attemptRef: { current: BlankChatLaunchAttempt | null };
	request: BlankChatLaunchRequest;
	mintId: () => string;
	createSession: (
		input: Omit<BlankChatLaunchRequest, "hostUrl" | "text"> & {
			commandId: string;
		},
	) => Promise<{ sessionId: string }>;
	sendPrompt: (input: {
		sessionId: string;
		commandId: string;
		clientId: string;
		text: string;
	}) => Promise<unknown>;
}): Promise<string> {
	const attempt = blankChatLaunchAttempt(attemptRef.current, request, mintId);
	attemptRef.current = attempt;
	if (!attempt.sessionId) {
		const { hostUrl: _hostUrl, text: _text, ...sessionInput } = request;
		const created = await createSession({
			...sessionInput,
			commandId: attempt.createCommandId,
		});
		attempt.sessionId = created.sessionId;
	}
	await sendPrompt({
		sessionId: attempt.sessionId,
		commandId: attempt.promptCommandId,
		clientId: attempt.promptClientId,
		text: request.text,
	});
	attemptRef.current = null;
	return attempt.sessionId;
}
