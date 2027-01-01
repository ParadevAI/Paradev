import { useCallback, useEffect, useRef } from "react";
import type { RunningTask } from "../../../../utils/runningTasks";

const SETTLE_MS = 2000;

/**
 * Stops one task and calls `onFail` when it still runs. The agent also answers
 * "not stopped" while a stop from another device is in progress, so the task
 * gets `settleMs` to leave the list first.
 */
export function useStopTask({
	tasks,
	stop,
	onFail,
	settleMs = SETTLE_MS,
}: {
	tasks: readonly RunningTask[];
	stop: (taskId: string) => Promise<boolean>;
	onFail: (cause?: unknown) => void;
	settleMs?: number;
}): (taskId: string) => Promise<void> {
	const latest = useRef(tasks);
	useEffect(() => {
		latest.current = tasks;
		return () => {
			latest.current = [];
		};
	}, [tasks]);
	return useCallback(
		(taskId) =>
			stop(taskId).then(async (stopped) => {
				if (stopped) return;
				await new Promise((resolve) => setTimeout(resolve, settleMs));
				if (latest.current.some((task) => task.id === taskId)) onFail();
			}, onFail),
		[stop, onFail, settleMs],
	);
}
