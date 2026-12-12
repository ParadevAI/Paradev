import { createWhenReachable } from "@superset/chat/client";
import { TRPCClientError } from "@trpc/client";

export const CHAT_START_LIMIT_MS = 5 * 60 * 1000;

const starts = new Map<string, Promise<string>>();

/** Creates a chat under a client terminal id, retrying until the host answers or the limit passes. */
export function startChat(
	terminalId: string,
	create: () => Promise<string>,
	{
		wait,
		now = Date.now,
	}: {
		wait?: Parameters<typeof createWhenReachable>[0]["wait"];
		now?: () => number;
	} = {},
): Promise<string> {
	const deadline = now() + CHAT_START_LIMIT_MS;
	const started = createWhenReachable({
		attempt: create,
		isReachableFailure: (error) =>
			error instanceof TRPCClientError && error.data != null,
		shouldContinue: () => starts.has(terminalId) && now() < deadline,
		wait,
	});
	starts.set(terminalId, started);
	return started;
}

export function chatStart(terminalId: string): Promise<string> | null {
	return starts.get(terminalId) ?? null;
}

export function forgetChatStart(terminalId: string): void {
	starts.delete(terminalId);
}
