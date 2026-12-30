import { useCallback, useEffect, useRef } from "react";
import type { RunningTask } from "../../../../utils/runningTasks";

/**
 * Stops one task and calls `onFail` when it still runs. The host also answers
 * "not stopped" for a task that ended or was stopped from another device first.
 */
export function useStopTask({
	tasks,
	stop,
	onFail,
}: {
	tasks: readonly RunningTask[];
	stop: (taskId: string) => Promise<boolean>;
	onFail: (cause?: unknown) => void;
}): (taskId: string) => Promise<void> {
	const latest = useRef(tasks);
	useEffect(() => {
		latest.current = tasks;
	}, [tasks]);
	return useCallback(
		(taskId) =>
			stop(taskId).then((stopped) => {
				if (stopped) return;
				if (latest.current.some((task) => task.id === taskId)) onFail();
			}, onFail),
		[stop, onFail],
	);
}
