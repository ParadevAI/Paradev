import { create } from "zustand";
import type { RunningTask } from "../../utils/runningTasks";

interface SessionRunningTasks {
	tasks: RunningTask[];
	stop: (taskId: string) => Promise<void>;
}

interface RunningTasksStore {
	bySessionId: Record<string, SessionRunningTasks>;
	publish: (sessionId: string, running: SessionRunningTasks) => void;
	clear: (sessionId: string) => void;
}

/** Hands the open chat's running tasks to the sheet that lists them. */
export const useRunningTasksStore = create<RunningTasksStore>()((set) => ({
	bySessionId: {},
	publish: (sessionId, running) =>
		set((state) => ({
			bySessionId: { ...state.bySessionId, [sessionId]: running },
		})),
	clear: (sessionId) =>
		set((state) => {
			const { [sessionId]: _cleared, ...bySessionId } = state.bySessionId;
			return { bySessionId };
		}),
}));
