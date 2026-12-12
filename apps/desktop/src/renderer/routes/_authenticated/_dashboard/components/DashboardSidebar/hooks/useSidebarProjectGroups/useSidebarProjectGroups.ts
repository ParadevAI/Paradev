import { useCallback, useLayoutEffect, useRef } from "react";
import { useUserPreferences } from "renderer/hooks/useUserPreferences";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { SIDEBAR_PROJECT_GROUP_LIMIT } from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal/schema";

/** User-made sidebar sections that hold projects, and the writes that change them. */
export function useSidebarProjectGroups() {
	const collections = useCollections();
	const { preferences, setSidebarProjectGroups } = useUserPreferences();
	const groups = preferences.sidebarProjectGroups;
	const groupsRef = useRef(groups);
	useLayoutEffect(() => {
		groupsRef.current = groups;
	});

	const setProjectGroup = useCallback(
		(projectId: string, groupId: string | null) => {
			const row = collections.sidebarProjects.get(projectId);
			if (!row || row.groupId === groupId) return;
			collections.sidebarProjects.update(projectId, (draft) => {
				draft.groupId = groupId;
			});
		},
		[collections],
	);

	const createGroup = useCallback(
		(name: string): string | null => {
			if (groupsRef.current.length >= SIDEBAR_PROJECT_GROUP_LIMIT) return null;
			const id = crypto.randomUUID();
			setSidebarProjectGroups([
				...groupsRef.current,
				{ id, name, isCollapsed: false },
			]);
			return id;
		},
		[setSidebarProjectGroups],
	);

	const renameGroup = useCallback(
		(groupId: string, name: string) => {
			setSidebarProjectGroups(
				groupsRef.current.map((group) =>
					group.id === groupId ? { ...group, name } : group,
				),
			);
		},
		[setSidebarProjectGroups],
	);

	const toggleGroupCollapsed = useCallback(
		(groupId: string) => {
			setSidebarProjectGroups(
				groupsRef.current.map((group) =>
					group.id === groupId
						? { ...group, isCollapsed: !group.isCollapsed }
						: group,
				),
			);
		},
		[setSidebarProjectGroups],
	);

	const removeGroup = useCallback(
		(groupId: string) => {
			for (const row of collections.sidebarProjects.state.values()) {
				if (row.groupId === groupId) setProjectGroup(row.projectId, null);
			}
			setSidebarProjectGroups(
				groupsRef.current.filter((group) => group.id !== groupId),
			);
		},
		[collections, setProjectGroup, setSidebarProjectGroups],
	);

	return {
		groups,
		canCreateGroup: groups.length < SIDEBAR_PROJECT_GROUP_LIMIT,
		createGroup,
		renameGroup,
		removeGroup,
		toggleGroupCollapsed,
		setProjectGroup,
	};
}
