import { create } from "zustand";

export const useUsageEmails = create<{
	hideEmails: boolean;
	toggleEmails: () => void;
}>((set) => ({
	hideEmails: false,
	toggleEmails: () => set(({ hideEmails }) => ({ hideEmails: !hideEmails })),
}));
