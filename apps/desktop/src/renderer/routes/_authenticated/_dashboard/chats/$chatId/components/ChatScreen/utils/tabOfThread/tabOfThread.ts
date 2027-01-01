import { type ChatState, findThread } from "@superset/chats-core";
import { taskTab } from "../../../../../stores/threadTabsStore";

/** A thread's tab: its task's, when this client holds the task. It does not hold those done long ago. */
export function tabOfThread(state: ChatState | null, threadId: string): string {
	const taskId = state && findThread(state, threadId)?.taskId;
	return taskId && state.tasks.some(({ id }) => id === taskId)
		? taskTab(taskId)
		: threadId;
}
