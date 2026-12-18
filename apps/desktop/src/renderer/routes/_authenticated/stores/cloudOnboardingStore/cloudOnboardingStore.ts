import type { CloudOnboardingOpenTrigger } from "renderer/routes/_authenticated/hooks/useCloudOnboardingGate";
import { create } from "zustand";

export interface CloudOnboardingRequest {
	userId: string;
	organizationId: string;
	trigger: CloudOnboardingOpenTrigger;
}

/** What onboarding hands to the new workspace screen for the first task. */
export interface CloudFirstTask {
	userId: string;
	organizationId: string;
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
	/** Kept until the first task starts, so a failed create can be tried again. */
	firstTask: CloudFirstTask | null;
	handOffFirstTask: (firstTask: CloudFirstTask) => void;
	clearFirstTask: () => void;
}

export const useCloudOnboardingStore = create<CloudOnboardingState>((set) => ({
	open: false,
	setOpen: (open) => set({ open }),
	request: null,
	requestOpen: (request) => set({ request }),
	clearRequest: () => set({ request: null }),
	firstTask: null,
	handOffFirstTask: (firstTask) => set({ firstTask }),
	clearFirstTask: () => set({ firstTask: null }),
}));
