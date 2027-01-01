import { create } from "zustand";

interface WorkspaceDrawerStore {
	open: boolean;
	setOpen: (open: boolean) => void;
}

export const useWorkspaceDrawerStore = create<WorkspaceDrawerStore>()(
	(set) => ({
		open: false,
		setOpen: (open) => set({ open }),
	}),
);
