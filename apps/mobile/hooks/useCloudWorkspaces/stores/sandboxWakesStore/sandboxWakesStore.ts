import { create } from "zustand";

/** Longer than a wake request may take, and than two polls of the list. */
const MAX_WAKE_MS = 90_000;

/**
 * `restarting`: the row can still go asleep and awake again. `answered`: the
 * box is up, so a row that says asleep is from before the wake.
 */
type SandboxWake = "restarting" | "answered";

interface SandboxWakesStore {
	byId: Record<string, SandboxWake>;
	put: (id: string, wake: SandboxWake) => void;
	end: (id: string) => void;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** Wakes that a cloud workspace's row does not show yet. */
export const useSandboxWakesStore = create<SandboxWakesStore>()((set, get) => ({
	byId: {},
	put: (id, wake) => {
		clearTimeout(timers.get(id));
		timers.set(
			id,
			setTimeout(() => get().end(id), MAX_WAKE_MS),
		);
		set(({ byId }) => ({ byId: { ...byId, [id]: wake } }));
	},
	end: (id) => {
		clearTimeout(timers.get(id));
		timers.delete(id);
		set(({ byId: { [id]: _ended, ...rest } }) => ({ byId: rest }));
	},
}));
