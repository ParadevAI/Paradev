import { create } from "zustand";

interface QuickCreateWorkspaceTarget {
	projectId: string | null;
}

interface QuickCreateWorkspaceIntentState {
	target: QuickCreateWorkspaceTarget | null;
	request: (projectId: string | null) => void;
	clear: () => void;
}

/**
 * Drives the globally-mounted QuickCreateWorkspaceMount: the command
 * palette's `Command.run` has no hook access, so it requests through this
 * store instead of calling `useQuickCreateWorkspace` directly.
 */
export const useQuickCreateWorkspaceIntent =
	create<QuickCreateWorkspaceIntentState>((set) => ({
		target: null,
		request: (projectId) => set({ target: { projectId } }),
		clear: () => set({ target: null }),
	}));
