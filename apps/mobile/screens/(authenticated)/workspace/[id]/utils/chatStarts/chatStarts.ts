import { createWhenReachable } from "@superset/chat/client";
import { TRPCClientError } from "@trpc/client";

const starts = new Map<string, Promise<string>>();

/** Creates a chat under a client terminal id, retrying until the host answers. */
export function startChat(
	terminalId: string,
	create: () => Promise<string>,
	wait?: Parameters<typeof createWhenReachable>[0]["wait"],
): Promise<string> {
	const started = createWhenReachable({
		attempt: create,
		isReachableFailure: (error) =>
			error instanceof TRPCClientError && error.data != null,
		shouldContinue: () => starts.has(terminalId),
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
