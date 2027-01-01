import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export const PROJECT_GROUP_LIMIT = 50;

export interface ProjectGroup {
	id: string;
	name: string;
	isCollapsed: boolean;
}

/**
 * Device-local sections that hold projects on Home, like desktop's sidebar
 * sections. A project in no section lists under Projects.
 */
interface ProjectGroupsStore {
	groups: ProjectGroup[];
	/** A project's `projectGroupKey` to the id of its section. */
	groupByProject: Record<string, string>;
	/** Null at the section limit. */
	createGroup: (name: string, projectKey?: string) => string | null;
	renameGroup: (groupId: string, name: string) => void;
	/** The section's projects stay, in no section. */
	removeGroup: (groupId: string) => void;
	toggleGroupCollapsed: (groupId: string) => void;
	setProjectGroup: (projectKey: string, groupId: string | null) => void;
}

const patchGroup = (
	groups: ProjectGroup[],
	groupId: string,
	patch: (group: ProjectGroup) => Partial<ProjectGroup>,
) =>
	groups.map((group) =>
		group.id === groupId ? { ...group, ...patch(group) } : group,
	);

export const useProjectGroupsStore = create<ProjectGroupsStore>()(
	persist(
		(set, get) => ({
			groups: [],
			groupByProject: {},
			createGroup: (name, projectKey) => {
				if (get().groups.length >= PROJECT_GROUP_LIMIT) return null;
				const id = randomUUID();
				set((state) => ({
					groups: [...state.groups, { id, name, isCollapsed: false }],
					groupByProject: projectKey
						? { ...state.groupByProject, [projectKey]: id }
						: state.groupByProject,
				}));
				return id;
			},
			renameGroup: (groupId, name) =>
				set((state) => ({
					groups: patchGroup(state.groups, groupId, () => ({ name })),
				})),
			removeGroup: (groupId) =>
				set((state) => ({
					groups: state.groups.filter((group) => group.id !== groupId),
					groupByProject: Object.fromEntries(
						Object.entries(state.groupByProject).filter(
							([, id]) => id !== groupId,
						),
					),
				})),
			toggleGroupCollapsed: (groupId) =>
				set((state) => ({
					groups: patchGroup(state.groups, groupId, (group) => ({
						isCollapsed: !group.isCollapsed,
					})),
				})),
			setProjectGroup: (projectKey, groupId) =>
				set((state) => {
					const { [projectKey]: _removed, ...rest } = state.groupByProject;
					return {
						groupByProject: groupId ? { ...rest, [projectKey]: groupId } : rest,
					};
				}),
		}),
		{
			name: "project-groups-v1",
			storage: createJSONStorage(() => AsyncStorage),
			partialize: ({ groups, groupByProject }) => ({ groups, groupByProject }),
		},
	),
);
