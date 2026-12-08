import { create } from "zustand";
import type { CloudWorkspaceRow } from "../../useCloudWorkspaces";

export interface PendingCloudLaunch {
	sessionId: string;
	terminalId: string;
	prompt: string;
	startedAt: number;
}

export interface PendingCloudCreate {
	row: CloudWorkspaceRow | null;
	launch: PendingCloudLaunch | null;
}

interface PendingCloudCreatesStore {
	byId: Record<string, PendingCloudCreate>;
	put: (id: string, patch: Partial<PendingCloudCreate>) => void;
}

export const usePendingCloudCreatesStore = create<PendingCloudCreatesStore>()(
	(set) => ({
		byId: {},
		put: (id, patch) =>
			set(({ byId: { [id]: current, ...rest } }) => {
				const next = { ...(current ?? { row: null, launch: null }), ...patch };
				return {
					byId: next.row || next.launch ? { ...rest, [id]: next } : rest,
				};
			}),
	}),
);
