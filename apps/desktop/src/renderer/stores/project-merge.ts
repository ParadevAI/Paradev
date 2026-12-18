import { z } from "zod";
import { create } from "zustand";

const pendingSchema = z.object({
	organizationId: z.string().uuid(),
	sourceId: z.string().uuid(),
	targetId: z.string().uuid(),
	repoIdentity: z.string().min(1),
	hostIds: z.array(z.string()).min(1).max(100),
	targetHostIds: z.array(z.string()).min(1).max(100),
	oldIds: z.array(z.string().uuid()).max(1000),
	started: z.boolean(),
});
export type PendingProjectMerge = z.infer<typeof pendingSchema>;

interface ProjectMergeState {
	pending: PendingProjectMerge | null;
	setPending: (pending: PendingProjectMerge | null) => void;
	open: boolean;
	setOpen: (open: boolean) => void;
}

function readPending(): PendingProjectMerge | null {
	try {
		const value = localStorage.getItem("pending-project-merge");
		return value ? pendingSchema.parse(JSON.parse(value)) : null;
	} catch {
		return null;
	}
}

export const useProjectMergeStore = create<ProjectMergeState>((set) => ({
	pending: readPending(),
	open: false,
	setPending: (pending) => {
		if (pending)
			localStorage.setItem("pending-project-merge", JSON.stringify(pending));
		else localStorage.removeItem("pending-project-merge");
		set({ pending });
	},
	setOpen: (open) => set({ open }),
}));
