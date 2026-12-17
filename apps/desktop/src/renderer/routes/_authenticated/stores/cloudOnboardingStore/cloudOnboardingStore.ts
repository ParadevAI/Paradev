import type { CloudOnboardingOpenTrigger } from "renderer/routes/_authenticated/hooks/useCloudOnboardingGate";
import { create } from "zustand";

export interface CloudOnboardingRequest {
	organizationId: string;
	trigger: CloudOnboardingOpenTrigger;
}

/** What onboarding hands to the new workspace screen for the first task. */
export interface CloudFirstTask {
	/** The agent picked in onboarding, when it is not the default one. */
	agentId: string | null;
	showedGitHub: boolean;
}

interface CloudOnboardingState {
	/** The modal is on screen, so a recheck counts as done in onboarding. */
	open: boolean;
	setOpen: (open: boolean) => void;
	/** Onboarding to open over the current page. */
	request: CloudOnboardingRequest | null;
	requestOpen: (request: CloudOnboardingRequest) => void;
	clearRequest: () => void;
	firstTask: CloudFirstTask | null;
	handOffFirstTask: (firstTask: CloudFirstTask) => void;
	takeFirstTask: () => CloudFirstTask | null;
}

export const useCloudOnboardingStore = create<CloudOnboardingState>(
	(set, get) => ({
		open: false,
		setOpen: (open) => set({ open }),
		request: null,
		requestOpen: (request) => set({ request }),
		clearRequest: () => set({ request: null }),
		firstTask: null,
		handOffFirstTask: (firstTask) => set({ firstTask }),
		takeFirstTask: () => {
			const { firstTask } = get();
			if (firstTask) set({ firstTask: null });
			return firstTask;
		},
	}),
);
