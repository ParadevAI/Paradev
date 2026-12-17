import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export const DEFAULT_AGENT_ID = "claude";

interface NewSessionPreferencesStore {
	/** Host agent config id (e.g. "claude", "codex") the next session launches. */
	agentId: string;
	/** "projectId:machineId" of the last used target. */
	targetKey: string | null;
	/** Draft base branch for the next session; null = default branch. */
	baseBranch: string | null;
	/** Cloud only. Null until picked; create falls back to the first. */
	environmentId: string | null;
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
	setTargetKey: (targetKey: string) => void;
	setBaseBranch: (baseBranch: string | null) => void;
	setEnvironmentId: (environmentId: string) => void;
	setModel: (presetId: string, model: string) => void;
	setEffort: (presetId: string, effort: string) => void;
	setMode: (presetId: string, mode: string) => void;
}

export const useNewSessionPreferencesStore =
	create<NewSessionPreferencesStore>()(
		persist(
			(set) => ({
				agentId: DEFAULT_AGENT_ID,
				targetKey: null,
				baseBranch: null,
				environmentId: null,
				modelByAgent: {},
				effortByAgent: {},
				modeByAgent: {},
				hasHydrated: false,
				setAgentId: (agentId) => set({ agentId }),
				setTargetKey: (targetKey) => set({ targetKey, baseBranch: null }),
				setBaseBranch: (baseBranch) => set({ baseBranch }),
				// A picked branch belongs to the repository it was listed from.
				setEnvironmentId: (environmentId) =>
					set({ environmentId, baseBranch: null }),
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
					targetKey: state.targetKey,
					environmentId: state.environmentId,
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
