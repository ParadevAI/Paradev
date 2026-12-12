import { createWhenReachable } from "@superset/chat/client";
import { TRPCClientError } from "@trpc/client";

export const CHAT_START_LIMIT_MS = 5 * 60 * 1000;

const starts = new Map<string, Promise<string>>();
const settled = new Set<string>();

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
	const settle = () => settled.add(terminalId);
	started.then(settle, settle);
	return started;
}

/** The start has answered, with a chat or a failure; its launch is no longer the tab to save. */
export function chatStartSettled(terminalId: string): boolean {
	return settled.has(terminalId);
}

export function chatStart(terminalId: string): Promise<string> | null {
	return starts.get(terminalId) ?? null;
}

/** A screen is done with a start. One still running keeps going until it settles, as desktop keeps its create alive. */
export function releaseChatStart(terminalId: string): void {
	if (!settled.delete(terminalId)) return;
	starts.delete(terminalId);
}
