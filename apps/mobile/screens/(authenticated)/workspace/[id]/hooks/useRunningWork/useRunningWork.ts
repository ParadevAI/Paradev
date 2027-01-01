import {
	emptySnapshot,
	runningTurnId,
	type SessionSnapshot,
} from "@superset/chat/core";
import { useTimeline } from "@superset/chat/react";
import { useMemo } from "react";
import { type RunningTask, runningTasks } from "../../utils/runningTasks";

const NOT_LOADED = emptySnapshot();

/**
 * What a chat runs now: its turn, and the background work desktop lists beside it.
 * `live` is null until the live chat has loaded: a saved copy says what ran when it was saved.
 */
export function useRunningWork(live: SessionSnapshot | null): {
	turnId: string | null;
	tasks: RunningTask[];
} {
	const snapshot = live ?? NOT_LOADED;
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
