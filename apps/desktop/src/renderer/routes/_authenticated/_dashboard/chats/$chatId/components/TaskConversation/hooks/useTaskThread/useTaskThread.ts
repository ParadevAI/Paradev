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
	threadSync: Pick<ThreadSync, "open" | "findOfTask">;
	subscribe: (listener: (signal: SyncSignal) => void) => () => void;
}

/** A task's thread, looked for among the chat's older threads too, and loaded. `threadId` is null when it has none. */
export function useTaskThread({
	state,
	task,
	threadSync,
	subscribe,
}: UseTaskThreadOptions): ThreadLoad & { threadId: string | null } {
	const [search, setSearch] = useState<"looking" | "none" | "failed">(
		"looking",
	);
	const threadId = threadOfTask(state, task.id)?.id ?? null;
	const isLooking = !threadId && search === "looking";
	const { id, chatId, createdAt } = task;
	const { findOfTask, open } = threadSync;
	useEffect(() => {
		if (!isLooking) return;
		let isCurrent = true;
		findOfTask({ id, chatId, createdAt }).then(
			(found) => isCurrent && !found && setSearch("none"),
			() => isCurrent && setSearch("failed"),
		);
		return () => {
			isCurrent = false;
		};
	}, [isLooking, findOfTask, id, chatId, createdAt]);

	const load = useOpenThread({ state, threadId, open, subscribe });
	const { retry: openAgain } = load;
	const retry = useCallback(() => {
		setSearch("looking");
		openAgain();
	}, [openAgain]);
	if (threadId) return { threadId, status: load.status, retry };
	return {
		threadId,
		status:
			search === "none" ? "ready" : search === "failed" ? "error" : "loading",
		retry,
	};
}
