import { runningBackgroundTasks } from "@superset/chat/core";
import type { BackgroundTask } from "@superset/chat/protocol";

export type RunningTask = Pick<
	BackgroundTask,
	"id" | "kind" | "name" | "detail" | "startedAtMs" | "canStop"
> & {
	/** Subagents running under this one, which stop with it. */
	nested: number;
};

/** The session's running work, oldest first. */
export function runningTasks(
	backgroundTasks: readonly BackgroundTask[] | undefined,
): RunningTask[] {
	return runningBackgroundTasks(backgroundTasks)
		.map(({ task, nested }) => ({ ...task, nested }))
		.sort((a, b) => a.startedAtMs - b.startedAtMs);
}
