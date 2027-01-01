import { runningTurnId, type SessionSnapshot } from "@superset/chat/core";
import { useTimeline } from "@superset/chat/react";
import { useMemo } from "react";
import { type RunningTask, runningTasks } from "../../utils/runningTasks";

/** What a chat runs now: its turn, and the background work desktop lists beside it. */
export function useRunningWork(snapshot: SessionSnapshot): {
	turnId: string | null;
	tasks: RunningTask[];
} {
	const { session, turns } = snapshot;
	const timeline = useTimeline(snapshot, { nestChildItems: true });
	const turnId = useMemo(() => runningTurnId(turns), [turns]);
	const tasks = useMemo(
		() =>
			runningTasks(
				session,
				turnId === null
					? undefined
					: timeline.find((group) => group.turnId === turnId),
			),
		[session, timeline, turnId],
	);
	return { turnId, tasks };
}
