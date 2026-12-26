import { create } from "zustand";

const HIGHLIGHT_MS = 1500;

interface ArchivedRestoreFailuresState {
	workspaceIds: ReadonlySet<string>;
	/** The row is highlighted for a moment once it is back in the Archived list. */
	mark: (workspaceId: string) => void;
}

export const useArchivedRestoreFailures = create<ArchivedRestoreFailuresState>(
	(set) => ({
		workspaceIds: new Set(),
		mark: (workspaceId) => {
			set((state) => ({
				workspaceIds: new Set(state.workspaceIds).add(workspaceId),
			}));
			setTimeout(() => {
				set((state) => {
					const workspaceIds = new Set(state.workspaceIds);
					workspaceIds.delete(workspaceId);
					return { workspaceIds };
				});
			}, HIGHLIGHT_MS);
		},
	}),
);
