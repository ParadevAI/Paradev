import type { DestroyWorkspaceError } from "renderer/hooks/host-service/useDestroyWorkspace";
import { create } from "zustand";

export interface BulkDeleteWorkspaceTarget {
	id: string;
	name: string;
	branch: string;
	hostId: string;
}

export interface BulkWorkspaceDeleteFailure {
	workspace: BulkDeleteWorkspaceTarget;
	error: DestroyWorkspaceError;
}

/**
 * Where a bulk delete request is: awaiting confirmation, destroying in the
 * background, or showing what could not be deleted.
 */
type BulkDeleteWorkspacesPhase = "confirm" | "running" | "failed";

/**
 * Drives the single dashboard-level bulk delete dialog
 * (BulkDeleteWorkspacesMount). Each destroy removes its row from the lists
 * as it starts, so a dialog mounted under a row or a selection would vanish
 * mid-run; every entry point requests through this store instead.
 * `requestId` keys the dialog so each request starts fresh, and the phase
 * transitions take it so a stale callback can't touch a newer request.
 */
interface BulkDeleteWorkspacesIntentState {
	requestId: number;
	targets: BulkDeleteWorkspaceTarget[];
	phase: BulkDeleteWorkspacesPhase;
	failures: BulkWorkspaceDeleteFailure[];
	request: (targets: BulkDeleteWorkspaceTarget[]) => void;
	markRunning: (requestId: number) => void;
	markFailed: (
		requestId: number,
		failures: BulkWorkspaceDeleteFailure[],
	) => void;
	close: (requestId: number) => void;
}

export const useBulkDeleteWorkspacesIntent =
	create<BulkDeleteWorkspacesIntentState>((set) => ({
		requestId: 0,
		targets: [],
		phase: "confirm",
		failures: [],
		request: (targets) =>
			set((state) =>
				targets.length === 0 || state.phase === "running"
					? state
					: {
							requestId: state.requestId + 1,
							targets,
							phase: "confirm",
							failures: [],
						},
			),
		markRunning: (requestId) =>
			set((state) =>
				state.requestId === requestId
					? { phase: "running", failures: [] }
					: state,
			),
		markFailed: (requestId, failures) =>
			set((state) =>
				state.requestId === requestId ? { phase: "failed", failures } : state,
			),
		close: (requestId) =>
			set((state) =>
				state.requestId === requestId
					? { targets: [], phase: "confirm", failures: [] }
					: state,
			),
	}));
