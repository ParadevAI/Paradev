import {
	foregroundSubagents,
	runningBackgroundTasks,
	type SessionSnapshot,
	type TurnGroup,
} from "@superset/chat/core";
import type { BackgroundTask } from "@superset/chat/protocol";

export type RunningTask = Pick<
	BackgroundTask,
	"id" | "kind" | "name" | "detail" | "startedAtMs" | "canStop"
> & {
	/** Subagents running under this one, which stop with it. */
	nested: number;
};

/** The work desktop lists in its Subagents and Background chips, oldest first. */
export function runningTasks(
	session: SessionSnapshot["session"],
	runningGroup: TurnGroup | undefined,
): RunningTask[] {
	const hidden = foregroundSubagents(
		runningGroup,
		session?.awaitingBackground === true,
	);
	return runningBackgroundTasks(session?.backgroundTasks)
		.filter(({ task }) => task.kind !== "subagent" || !hidden.has(task.id))
		.map(({ task, nested }) => ({ ...task, nested }))
		.sort((a, b) => a.startedAtMs - b.startedAtMs);
}
