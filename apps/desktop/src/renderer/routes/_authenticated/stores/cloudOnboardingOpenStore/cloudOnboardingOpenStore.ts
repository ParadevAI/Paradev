import { create } from "zustand";

interface CloudOnboardingOpenState {
	open: boolean;
	setOpen: (open: boolean) => void;
}

/** Whether the cloud onboarding modal is on screen, so a recheck can count as done in onboarding. */
export const useCloudOnboardingOpenStore = create<CloudOnboardingOpenState>(
	(set) => ({
		open: false,
		setOpen: (open) => set({ open }),
	}),
);
