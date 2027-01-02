import type { BackgroundTask } from "../../protocol/envelope";
import type { Item } from "../../protocol/items";
import { isSubagentCall } from "../subagents/subagents";
import type { TurnGroup } from "../timeline/deriveTimeline";

export type RunningBackgroundTask = {
	task: BackgroundTask;
	/** Subagents running under this one, which stop with it. */
	nested: number;
};

export function isRunningTask(task: BackgroundTask): boolean {
	return (
		task.kind !== "subagent" ||
		task.subagentStatus === undefined ||
		task.subagentStatus === "running"
	);
}

/** Subagents the running turn waits on and shows itself, so lists of running work leave them out. */
export function foregroundSubagents(
	runningGroup: TurnGroup | undefined,
	awaitingBackground: boolean,
): ReadonlySet<string> {
	if (awaitingBackground) return new Set();
	const items = (runningGroup?.entries ?? []).flatMap((entry): Item[] =>
		entry.kind === "tool_run" ? entry.items : [entry.item],
	);
	return new Set(items.filter(isSubagentCall).map((item) => item.id));
}

/** The session's running work, with nested subagents counted on their topmost parent. */
export function runningBackgroundTasks(
	backgroundTasks: readonly BackgroundTask[] | undefined,
): RunningBackgroundTask[] {
	const running = (backgroundTasks ?? []).filter(isRunningTask);
	const subagents = new Map(
		running
			.filter((task) => task.kind === "subagent")
			.map((task) => [task.id, task]),
	);
	const topOf = (task: BackgroundTask): BackgroundTask => {
		if (task.kind !== "subagent") return task;
		const seen = new Set<string>();
		let top = task;
		while (top.parentId && !seen.has(top.id)) {
			seen.add(top.id);
			const parent = subagents.get(top.parentId);
			if (!parent) break;
			top = parent;
		}
		return top;
	};
	const nested = new Map<string, number>();
	for (const task of running) {
		const top = topOf(task);
		if (top !== task) nested.set(top.id, (nested.get(top.id) ?? 0) + 1);
	}
	return running
		.filter((task) => topOf(task) === task)
		.map((task) => ({ task, nested: nested.get(task.id) ?? 0 }));
}
