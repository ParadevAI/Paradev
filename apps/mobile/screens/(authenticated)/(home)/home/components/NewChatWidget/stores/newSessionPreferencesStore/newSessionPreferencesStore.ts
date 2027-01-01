import AsyncStorage from "@react-native-async-storage/async-storage";
import type { MachineSize } from "@superset/shared/billing";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export const DEFAULT_AGENT_ID = "claude";

/** The key a place or a cloud project map uses for "No project". */
export const NO_PROJECT_KEY = "none";

interface NewSessionPreferencesStore {
	/** Host agent config id (e.g. "claude", "codex") the next session launches. */
	agentId: string;
	/** The machine the next session runs on, or `CLOUD_TARGET_ID`. Null until picked. */
	placeId: string | null;
	/** The project last picked in each place. */
	projectByPlace: Record<string, string>;
	/** Draft base branch for the next session; null = default branch. */
	baseBranch: string | null;
	/** Cloud only: the environment last picked for each project. */
	environmentByProject: Record<string, string>;
	/** Cloud only: the size last picked for each environment. No entry = its default. */
	machineSizeByEnvironment: Record<string, MachineSize>;
	/**
	 * Last-picked model, effort and permission mode per launch preset
	 * ("claude", "codex", …). No entry means our default. Keyed by preset rather than
	 * host config id so a pick survives host switches, same as the desktop's
	 * per-preset maps.
	 */
	modelByAgent: Record<string, string>;
	effortByAgent: Record<string, string>;
	modeByAgent: Record<string, string>;
	/** False until AsyncStorage has answered — the saved picks aren't here yet. */
	hasHydrated: boolean;
	setAgentId: (agentId: string) => void;
	setPlaceId: (placeId: string) => void;
	setProject: (placeId: string, projectId: string | null) => void;
	setBaseBranch: (baseBranch: string | null) => void;
	setEnvironment: (projectId: string | null, environmentId: string) => void;
	/** Null forgets the pick. */
	setMachineSize: (environmentId: string, size: MachineSize | null) => void;
	setModel: (presetId: string, model: string) => void;
	setEffort: (presetId: string, effort: string) => void;
	setMode: (presetId: string, mode: string) => void;
}

export const useNewSessionPreferencesStore =
	create<NewSessionPreferencesStore>()(
		persist(
			(set) => ({
				agentId: DEFAULT_AGENT_ID,
				placeId: null,
				projectByPlace: {},
				baseBranch: null,
				environmentByProject: {},
				machineSizeByEnvironment: {},
				modelByAgent: {},
				effortByAgent: {},
				modeByAgent: {},
				hasHydrated: false,
				setAgentId: (agentId) => set({ agentId }),
				setPlaceId: (placeId) => set({ placeId, baseBranch: null }),
				setProject: (placeId, projectId) =>
					set((state) => ({
						placeId,
						baseBranch: null,
						projectByPlace: {
							...state.projectByPlace,
							[placeId]: projectId ?? NO_PROJECT_KEY,
						},
					})),
				setBaseBranch: (baseBranch) => set({ baseBranch }),
				// Another environment can open another repository, without that branch.
				setEnvironment: (projectId, environmentId) =>
					set((state) => ({
						baseBranch: null,
						environmentByProject: {
							...state.environmentByProject,
							[projectId ?? NO_PROJECT_KEY]: environmentId,
						},
					})),
				setMachineSize: (environmentId, size) =>
					set((state) => {
						const { [environmentId]: _, ...others } =
							state.machineSizeByEnvironment;
						return {
							machineSizeByEnvironment: size
								? { ...others, [environmentId]: size }
								: others,
						};
					}),
				setModel: (presetId, model) =>
					set((state) => ({
						modelByAgent: { ...state.modelByAgent, [presetId]: model },
					})),
				setEffort: (presetId, effort) =>
					set((state) => ({
						effortByAgent: { ...state.effortByAgent, [presetId]: effort },
					})),
				setMode: (presetId, mode) =>
					set((state) => ({
						modeByAgent: { ...state.modeByAgent, [presetId]: mode },
					})),
			}),
			{
				name: "new-session-preferences",
				storage: createJSONStorage(() => AsyncStorage),
				partialize: (state) => ({
					agentId: state.agentId,
					placeId: state.placeId,
					projectByPlace: state.projectByPlace,
					environmentByProject: state.environmentByProject,
					machineSizeByEnvironment: state.machineSizeByEnvironment,
					modelByAgent: state.modelByAgent,
					effortByAgent: state.effortByAgent,
					modeByAgent: state.modeByAgent,
				}),
				// Same async-rehydration window as the filter store: until this
				// flips, the composer would fall back to a default target instead
				// of the last used one.
				onRehydrateStorage: () => () =>
					useNewSessionPreferencesStore.setState({ hasHydrated: true }),
			},
		),
	);
