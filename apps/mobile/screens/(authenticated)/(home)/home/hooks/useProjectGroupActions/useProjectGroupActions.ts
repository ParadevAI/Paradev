import { useLingui } from "@lingui/react/macro";
import { prompt } from "@superset/alert-prompt";
import { useMemo } from "react";
import {
	PROJECT_GROUP_LIMIT,
	useProjectGroupsStore,
} from "../../stores/projectGroupsStore";

export interface ProjectGroupActions {
	options: { id: string; name: string }[];
	/** False at the section limit. */
	canCreate: boolean;
	/** Asks for a name; the new section takes the project when given. */
	create: (projectKey?: string) => Promise<void>;
	rename: (groupId: string) => Promise<void>;
	remove: (groupId: string) => void;
	toggleCollapsed: (groupId: string) => void;
	/** Files the project under the section, or under none when null. */
	move: (projectKey: string, groupId: string | null) => void;
}

/** Desktop's sidebar section actions for Home's projects. */
export function useProjectGroupActions(): ProjectGroupActions {
	const { t } = useLingui();
	const groups = useProjectGroupsStore((state) => state.groups);
	return useMemo(() => {
		const store = useProjectGroupsStore.getState;
		const askName = async (options: {
			title: string;
			confirmText: string;
			defaultValue?: string;
		}) =>
			(
				await prompt({
					...options,
					placeholder: t({ message: "Section name" }),
					selectText: true,
				})
			)?.trim() || null;
		return {
			options: groups.map(({ id, name }) => ({ id, name })),
			canCreate: groups.length < PROJECT_GROUP_LIMIT,
			create: async (projectKey) => {
				const name = await askName({
					title: t({ message: "New section" }),
					confirmText: t({ message: "Create" }),
				});
				if (name) store().createGroup(name, projectKey);
			},
			rename: async (groupId) => {
				const group = store().groups.find((item) => item.id === groupId);
				if (!group) return;
				const name = await askName({
					title: t({ message: "Rename section" }),
					confirmText: t({ message: "Rename" }),
					defaultValue: group.name,
				});
				if (name && name !== group.name) store().renameGroup(groupId, name);
			},
			remove: (groupId) => store().removeGroup(groupId),
			toggleCollapsed: (groupId) => store().toggleGroupCollapsed(groupId),
			move: (projectKey, groupId) =>
				store().setProjectGroup(projectKey, groupId),
		};
	}, [groups, t]);
}
