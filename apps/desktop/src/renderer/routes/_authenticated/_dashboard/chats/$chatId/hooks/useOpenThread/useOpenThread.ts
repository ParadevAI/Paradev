import type { ChatState } from "@superset/chats-core";
import {
	isNewThread,
	type SyncSignal,
	type ThreadSync,
} from "@superset/chats-sync";
import { useCallback, useEffect, useRef, useState } from "react";
import { isThreadGone } from "../../utils/isThreadGone";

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
	/** The thread is not there for this person; without it, that is a failed load. */
	onGone?: (threadId: string) => void;
}

/** Loads a thread on screen, and again when the app may have missed what came in it. */
export function useOpenThread({
	state,
	threadId,
	open,
	subscribe,
	onGone,
}: UseOpenThreadOptions): ThreadLoad {
	const [failedId, setFailedId] = useState<string | null>(null);
	const gone = useRef(onGone);
	gone.current = onGone;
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
		open(threadId).catch((error: unknown) => {
			if (!isCurrent) return;
			if (gone.current && isThreadGone(error)) gone.current(threadId);
			else setFailedId(threadId);
		});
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
