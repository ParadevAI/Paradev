import { createWhenReachable } from "@superset/chat/client";
import { TRPCClientError } from "@trpc/client";
import type { StoredLaunch } from "@/screens/(authenticated)/stores/lastSessionTabStore";

export const CHAT_START_LIMIT_MS = 5 * 60 * 1000;

const starts = new Map<string, Promise<string>>();
const settled = new Set<string>();
const launches = new Map<string, StoredLaunch>();

/** Creates a chat under a client terminal id, retrying until the host answers or the limit passes. */
export function startChat(
	terminalId: string,
	create: () => Promise<string>,
	{
		wait,
		now = Date.now,
		startedAt = now(),
		launch,
	}: {
		wait?: Parameters<typeof createWhenReachable>[0]["wait"];
		now?: () => number;
		/** When the user first asked for the chat; the limit counts from there. */
		startedAt?: number;
		/** The launch this start opens, saved as the tab only while it runs. */
		launch?: StoredLaunch;
	} = {},
): Promise<string> {
	const deadline = startedAt + CHAT_START_LIMIT_MS;
	const started = createWhenReachable({
		attempt: create,
		isReachableFailure: (error) =>
			error instanceof TRPCClientError && error.data != null,
		shouldContinue: () => starts.has(terminalId) && now() < deadline,
		wait,
	});
	starts.set(terminalId, started);
	if (launch) launches.set(terminalId, launch);
	const settle = () => {
		settled.add(terminalId);
		launches.delete(terminalId);
	};
	started.then(settle, settle);
	return started;
}

/** The launch a start is opening, until the start answers with a chat or a failure. */
export function runningLaunch(terminalId: string): StoredLaunch | null {
	return launches.get(terminalId) ?? null;
}

/** A start this old is past its limit: it fails instead of trying again. */
export function startOutlived(startedAt: number, now: number): boolean {
	return now - startedAt >= CHAT_START_LIMIT_MS;
}

export function chatStart(terminalId: string): Promise<string> | null {
	return starts.get(terminalId) ?? null;
}

/** A screen is done with a start. One still running keeps going until it settles, as desktop keeps its create alive. */
export function releaseChatStart(terminalId: string): void {
	if (!settled.delete(terminalId)) return;
	starts.delete(terminalId);
}
