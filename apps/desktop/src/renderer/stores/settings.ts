import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ChangesOpenTarget = "pane" | "tab";

export interface RailUsagePreferences {
	customized?: boolean;
	hiddenProviders: (UsageAccount["agent"] | "pdev")[];
	selectedAccounts: Partial<Record<UsageAccount["agent"], string[]>>;
}

export const DEFAULT_RAIL_USAGE: RailUsagePreferences = {
	hiddenProviders: [],
	selectedAccounts: {},
};

interface Settings {
	diffStyle: "split" | "unified";
	showDiffComments: boolean;
	expandUnchanged: boolean;
	/** How the top-bar Changes button (and ⌘⇧G) opens the Changes surface:
	 * split the current tab, or focus/create a dedicated tab. */
	changesOpenTarget: ChangesOpenTarget;
	dictationEnabled: boolean;
	/** BCP-47 locale for on-device dictation; null follows the system. */
	dictationLanguage: string | null;
	showParadevAnywhereButton: boolean;
	showRailUsage: boolean;
	railUsage: RailUsagePreferences;
}

interface SettingsStore extends Settings {
	update: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
}

export const useSettings = create<SettingsStore>()(
	persist(
		(set) => ({
			diffStyle: "split",
			showDiffComments: true,
			expandUnchanged: false,
			changesOpenTarget: "pane",
			dictationEnabled: true,
			dictationLanguage: null,
			showParadevAnywhereButton: true,
			showRailUsage: true,
			railUsage: DEFAULT_RAIL_USAGE,
			update: (key, value) => set({ [key]: value }),
		}),
		{
			name: "settings",
			version: 1,
			migrate: (persisted) => persisted as SettingsStore,
		},
	),
);
