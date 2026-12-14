import type { TerminalLifecyclePayload } from "@superset/workspace-client";
import type { WorkspaceRunTerminalState } from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal";

export function markStopped(
	state: WorkspaceRunTerminalState,
	stoppedAt: number,
	overrides?: Partial<
		Pick<WorkspaceRunTerminalState, "exitCode" | "signal" | "state">
	>,
) {
	state.state =
		overrides?.state ??
		(state.stopRequestedAt ? "stopped-by-user" : "stopped-by-exit");
	state.stoppedAt = stoppedAt;
	if (overrides?.exitCode !== undefined) state.exitCode = overrides.exitCode;
	if (overrides?.signal !== undefined) state.signal = overrides.signal;
}

export function applyWorkspaceRunLifecycleEvent(
	states: Record<string, WorkspaceRunTerminalState>,
	payload: TerminalLifecyclePayload,
): void {
	if (
		payload.eventType !== "exit" &&
		payload.eventType !== "command-finished"
	) {
		return;
	}
	const state = states[payload.terminalId];
	if (!state || state.state !== "running") return;
	markStopped(
		state,
		payload.occurredAt,
		payload.eventType === "exit"
			? { exitCode: payload.exitCode, signal: payload.signal }
			: undefined,
	);
}

/**
 * A live boot run is this workspace's run unless the recorded one is still
 * running or stopped after that PTY started: a wake reuses the terminal id,
 * but a command typed after a stop is not the run.
 */
export function isNewBootRun(
	state: WorkspaceRunTerminalState | undefined,
	sessionCreatedAt: number | undefined,
): boolean {
	if (!state) return true;
	if (state.state === "running" || sessionCreatedAt === undefined) return false;
	return sessionCreatedAt > (state.stoppedAt ?? state.startedAt);
}
