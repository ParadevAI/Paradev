import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
	type LaunchTabs,
	rememberLaunch,
	rememberSession,
	type StoredLaunch,
	settleLaunch,
	withoutBareLaunches,
} from "./utils/launchTab";
import type { SessionTabKind } from "./utils/rememberTab";

/**
 * Same bound as desktop's v2 pane selection: past any number of workspaces a
 * phone opens, but finite, so ids for workspaces deleted on some other machine
 * cannot pile up here forever. Nothing else tells this device that a workspace
 * is gone — the home list only ever names one host's.
 */
const MAX_REMEMBERED_WORKSPACES = 100;

/**
 * Device-local last active tab: workspaceId → the session that was attached
 * when the user last left the workspace, so reopening it lands where they
 * were rather than on the first tab. Only a hint — a session that has since
 * exited is no longer in the strip, and the screen falls back to the first
 * row.
 */
interface LastSessionTabStore extends LaunchTabs {
	/** False until AsyncStorage answers — the first tab would win the race. */
	hasHydrated: boolean;
	setLastSessionTab: (
		workspaceId: string,
		terminalId: string,
		kind: SessionTabKind | null,
	) => void;
	setLaunchTab: (workspaceId: string, launch: StoredLaunch) => void;
	launchSettled: (
		workspaceId: string,
		launchId: string,
		sessionId: string | null,
	) => void;
}

export const useLastSessionTabStore = create<LastSessionTabStore>()(
	persist(
		(set) => ({
			tabByWorkspace: {},
			kindByWorkspace: {},
			launchByWorkspace: {},
			hasHydrated: false,
			setLastSessionTab: (workspaceId, terminalId, kind) => {
				set((state) =>
					rememberSession(
						state,
						workspaceId,
						terminalId,
						kind,
						MAX_REMEMBERED_WORKSPACES,
					),
				);
			},
			setLaunchTab: (workspaceId, launch) => {
				set((state) =>
					rememberLaunch(state, workspaceId, launch, MAX_REMEMBERED_WORKSPACES),
				);
			},
			launchSettled: (workspaceId, launchId, sessionId) => {
				set((state) => settleLaunch(state, workspaceId, launchId, sessionId));
			},
		}),
		{
			name: "last-session-tab-v1",
			storage: createJSONStorage(() => AsyncStorage),
			version: 1,
			migrate: (persisted, version) =>
				version < 1
					? withoutBareLaunches(
							persisted as Parameters<typeof withoutBareLaunches>[0],
						)
					: (persisted as LaunchTabs),
			partialize: ({ tabByWorkspace, kindByWorkspace, launchByWorkspace }) => ({
				tabByWorkspace,
				kindByWorkspace,
				launchByWorkspace,
			}),
			// Flips on storage errors too, so a failed read falls back to the
			// first tab rather than leaving the screen on its spinner.
			onRehydrateStorage: () => () =>
				useLastSessionTabStore.setState({ hasHydrated: true }),
		},
	),
);
