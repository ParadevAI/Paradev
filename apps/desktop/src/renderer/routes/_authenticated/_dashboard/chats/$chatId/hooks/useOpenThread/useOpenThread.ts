import type { ChatState } from "@superset/chats-core";
import {
	isNewThread,
	type SyncSignal,
	type ThreadSync,
} from "@superset/chats-sync";
import { useCallback, useEffect, useState } from "react";

export interface ThreadLoad {
	status: "loading" | "ready" | "error";
	retry: () => void;
}

interface UseOpenThreadOptions {
	state: Pick<ChatState, "threadMessages"> | null;
	/** Null while it is not known which thread to load. */
	threadId: string | null;
	open: ThreadSync["open"] | undefined;
	subscribe:
		| ((listener: (signal: SyncSignal) => void) => () => void)
		| undefined;
}

/** Loads a thread on screen, and again when the app may have missed what came in it. */
export function useOpenThread({
	state,
	threadId,
	open,
	subscribe,
}: UseOpenThreadOptions): ThreadLoad {
	const [failedId, setFailedId] = useState<string | null>(null);
	const isNew = threadId !== null && isNewThread(threadId);
	const held = threadId ? state?.threadMessages?.[threadId] : undefined;
	const needsLoad =
		threadId !== null &&
		!isNew &&
		(!held || !!held.stale) &&
		failedId !== threadId;

	useEffect(() => {
		if (!needsLoad || !threadId || !open) return;
		let isCurrent = true;
		open(threadId).catch(() => isCurrent && setFailedId(threadId));
		return () => {
			isCurrent = false;
		};
	}, [needsLoad, threadId, open]);

	const retry = useCallback(() => setFailedId(null), []);
	useEffect(
		() => subscribe?.((signal) => signal.type === "bootstrapped" && retry()),
		[subscribe, retry],
	);

	return {
		status:
			isNew || held ? "ready" : failedId === threadId ? "error" : "loading",
		retry,
	};
}
