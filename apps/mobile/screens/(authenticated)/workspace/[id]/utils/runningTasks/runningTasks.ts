import type { BackgroundTask } from "@superset/chat/protocol";

export interface RunningTask {
	id: string;
	kind: BackgroundTask["kind"];
	name: string;
	detail: string | undefined;
	startedAtMs: number;
	canStop: boolean;
	/** Subagents running under this one, which stop with it. */
	nested: number;
}

function isRunning(task: BackgroundTask): boolean {
	return (
		task.kind !== "subagent" ||
		task.subagentStatus === undefined ||
		task.subagentStatus === "running"
	);
}

/** The session's running work, oldest first, with nested subagents counted on their topmost parent. */
export function runningTasks(
	backgroundTasks: readonly BackgroundTask[] | undefined,
): RunningTask[] {
	const running = (backgroundTasks ?? []).filter(isRunning);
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
		.map((task) => ({
			id: task.id,
			kind: task.kind,
			name: task.name,
			detail: task.detail,
			startedAtMs: task.startedAtMs,
			canStop: task.canStop,
			nested: nested.get(task.id) ?? 0,
		}))
		.sort((a, b) => a.startedAtMs - b.startedAtMs);
}
