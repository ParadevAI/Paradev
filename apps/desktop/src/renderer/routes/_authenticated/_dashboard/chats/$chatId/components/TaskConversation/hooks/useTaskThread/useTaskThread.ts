import { type ChatState, type Task, threadOfTask } from "@superset/chats-core";
import type { SyncSignal, ThreadSync } from "@superset/chats-sync";
import { useCallback, useEffect, useState } from "react";
import {
	type ThreadLoad,
	useOpenThread,
} from "../../../../hooks/useOpenThread";

interface UseTaskThreadOptions {
	state: ChatState;
	task: Task;
	threadSync: Pick<ThreadSync, "open" | "openOfTask">;
	subscribe: (listener: (signal: SyncSignal) => void) => () => void;
}

/** A task's thread, made when it has none, and loaded. `threadId` is null until the server has given it. */
export function useTaskThread({
	state,
	task,
	threadSync,
	subscribe,
}: UseTaskThreadOptions): ThreadLoad & { threadId: string | null } {
	const [failed, setFailed] = useState(false);
	const threadId = threadOfTask(state, task.id)?.id ?? null;
	const isWanted = !threadId && !failed;
	const { id, chatId } = task;
	const { openOfTask, open } = threadSync;
	useEffect(() => {
		if (!isWanted) return;
		let isCurrent = true;
		openOfTask({ id, chatId }).catch(() => isCurrent && setFailed(true));
		return () => {
			isCurrent = false;
		};
	}, [isWanted, openOfTask, id, chatId]);

	useEffect(
		() =>
			subscribe((signal) => signal.type === "bootstrapped" && setFailed(false)),
		[subscribe],
	);

	const load = useOpenThread({ state, threadId, open, subscribe });
	const { retry: openAgain } = load;
	const retry = useCallback(() => {
		setFailed(false);
		openAgain();
	}, [openAgain]);
	if (threadId) return { threadId, status: load.status, retry };
	return { threadId, status: failed ? "error" : "loading", retry };
}
