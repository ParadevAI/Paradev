import { create } from "zustand";
import { devtools, persist } from "zustand/middleware";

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
	automations: readonly { id: string }[],
) {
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

export const useAutomationFailuresStore = create<AutomationFailuresState>()(
	devtools(
		persist(
			(set) => ({
				lastSeenFailureAt: 0,
				seenOnPage: new Set<string>(),
				markFailuresSeen: (latest, shown) => {
					set((state) => {
						const visible = new Set(shown.map(key));
						if (
							!latest.some(
								(run) => isUnseen(state, run) && visible.has(key(run)),
							)
						)
							return state;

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
						return next;
					});
				},
			}),
			{
				name: "automation-failures-v1",
				version: 1,
				partialize: ({ lastSeenFailureAt, lastSeenMissedAt }) => ({
					lastSeenFailureAt,
					lastSeenMissedAt,
				}),
			},
		),
		{ name: "AutomationFailures" },
	),
);
