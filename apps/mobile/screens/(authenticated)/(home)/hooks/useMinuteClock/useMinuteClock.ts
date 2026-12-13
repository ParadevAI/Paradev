import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { createClock } from "./utils/createClock";

const MINUTE_MS = 60_000;

export const minuteClock = createClock(MINUTE_MS, {
	now: () => Date.now(),
	setInterval: (run, ms) => setInterval(run, ms),
	clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>),
	isAppActive: () => AppState.currentState === "active",
	onAppActiveChange: (listener) => {
		const subscription = AppState.addEventListener("change", (state) =>
			listener(state === "active"),
		);
		return () => subscription.remove();
	},
});

const subscribeNever = () => () => {};

/**
 * The time, moved on once a minute, for text such as "seen 3 minutes ago".
 * Only the component that calls it re-renders, and only while `enabled`.
 */
export function useMinuteClock(enabled: boolean): number {
	return useSyncExternalStore(
		enabled ? minuteClock.subscribe : subscribeNever,
		minuteClock.getSnapshot,
	);
}
