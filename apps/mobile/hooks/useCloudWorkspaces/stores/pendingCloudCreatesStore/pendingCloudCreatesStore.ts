import { create } from "zustand";
import type { CloudWorkspaceRow } from "../../useCloudWorkspaces";

export interface PendingCloudLaunch {
	sessionId: string;
	prompt: string;
}

interface PendingCloudCreatesStore {
	rowById: Record<string, CloudWorkspaceRow>;
	launchByWorkspaceId: Record<string, PendingCloudLaunch>;
	begin: (row: CloudWorkspaceRow, launch: PendingCloudLaunch | null) => void;
	settle: (id: string) => void;
	endLaunch: (id: string) => void;
	fail: (id: string) => void;
}

function without<Value>(
	record: Record<string, Value>,
	id: string,
): Record<string, Value> {
	if (!(id in record)) return record;
	const { [id]: _removed, ...rest } = record;
	return rest;
}

export const usePendingCloudCreatesStore = create<PendingCloudCreatesStore>()(
	(set) => ({
		rowById: {},
		launchByWorkspaceId: {},
		begin: (row, launch) =>
			set((state) => ({
				rowById: { ...state.rowById, [row.id]: row },
				launchByWorkspaceId: launch
					? { ...state.launchByWorkspaceId, [row.id]: launch }
					: state.launchByWorkspaceId,
			})),
		settle: (id) => set((state) => ({ rowById: without(state.rowById, id) })),
		endLaunch: (id) =>
			set((state) => ({
				launchByWorkspaceId: without(state.launchByWorkspaceId, id),
			})),
		fail: (id) =>
			set((state) => ({
				rowById: without(state.rowById, id),
				launchByWorkspaceId: without(state.launchByWorkspaceId, id),
			})),
	}),
);
