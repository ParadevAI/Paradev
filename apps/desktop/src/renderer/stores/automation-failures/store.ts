import { create } from "zustand";
import { createJSONStorage, devtools, persist } from "zustand/middleware";

export interface Failure {
	automationId: string;
	status: "dispatch_failed" | "skipped_offline";
	at: number;
}

export interface AutomationFailuresState {
	lastSeenFailureAt: number;
	lastSeenMissedAt?: number;
	seenOnPage: ReadonlySet<string>;
	markFailuresSeen: (latest: Failure[], shown: Failure[]) => void;
}

function key(run: Failure) {
	return `${run.automationId}:${run.status}:${run.at}`;
}

export function activeFailures(
	failures: Failure[],
	automations: readonly { id: string }[] | undefined,
) {
	if (!automations) return failures;
	const ids = new Set(automations.map(({ id }) => id));
	return failures.filter(({ automationId }) => ids.has(automationId));
}

export function isUnseen(state: AutomationFailuresState, run: Failure) {
	const through =
		run.status === "skipped_offline"
			? (state.lastSeenMissedAt ?? state.lastSeenFailureAt)
			: state.lastSeenFailureAt;
	return run.at > through && !state.seenOnPage.has(key(run));
}

type Watermarks = Pick<
	AutomationFailuresState,
	"lastSeenFailureAt" | "lastSeenMissedAt"
>;

export function mergeWatermarks(local: Watermarks, committed: Watermarks) {
	return {
		lastSeenFailureAt: Math.max(
			local.lastSeenFailureAt,
			committed.lastSeenFailureAt,
		),
		lastSeenMissedAt: Math.max(
			local.lastSeenMissedAt ?? local.lastSeenFailureAt,
			committed.lastSeenMissedAt ?? committed.lastSeenFailureAt,
		),
	};
}

const storage = createJSONStorage<Watermarks>(() => localStorage);

export const useAutomationFailuresStore = create<AutomationFailuresState>()(
	devtools(
		persist(
			(set) => ({
				lastSeenFailureAt: 0,
				seenOnPage: new Set<string>(),
				markFailuresSeen: (latest, shown) => {
					set((state) => {
						const visible = new Set(shown.map(key));
						// A page may omit older failures. Keep partial acknowledgements in
						// memory until a whole category can advance its persisted timestamp.
						const seenOnPage = new Set<string>();
						const next = {
							lastSeenFailureAt: state.lastSeenFailureAt,
							lastSeenMissedAt:
								state.lastSeenMissedAt ?? state.lastSeenFailureAt,
							seenOnPage,
						};
						for (const status of [
							"dispatch_failed",
							"skipped_offline",
						] as const) {
							const field =
								status === "dispatch_failed"
									? "lastSeenFailureAt"
									: "lastSeenMissedAt";
							const pending = latest.filter(
								(run) => run.status === status && run.at > next[field],
							);
							const seen = pending.filter(
								(run) =>
									visible.has(key(run)) || state.seenOnPage.has(key(run)),
							);
							if (seen.length === pending.length) {
								for (const run of seen)
									next[field] = Math.max(next[field], run.at);
							} else {
								for (const run of seen) seenOnPage.add(key(run));
							}
						}
						if (
							next.lastSeenFailureAt === state.lastSeenFailureAt &&
							next.lastSeenMissedAt ===
								(state.lastSeenMissedAt ?? state.lastSeenFailureAt) &&
							seenOnPage.size === state.seenOnPage.size &&
							[...seenOnPage].every((id) => state.seenOnPage.has(id))
						)
							return state;
						return next;
					});
				},
			}),
			{
				name: "automation-failures-v1",
				version: 1,
				storage: storage && {
					...storage,
					setItem: (name, value) => {
						const previous = storage.getItem(name);
						if (
							!previous ||
							previous instanceof Promise ||
							previous.version !== value.version
						)
							return storage.setItem(name, value);
						return storage.setItem(name, {
							...value,
							state: mergeWatermarks(value.state, previous.state),
						});
					},
				},
				partialize: ({ lastSeenFailureAt, lastSeenMissedAt }) => ({
					lastSeenFailureAt,
					lastSeenMissedAt,
				}),
			},
		),
		{ name: "AutomationFailures" },
	),
);
