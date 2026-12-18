import {
	buildSidebarFolderKey,
	parseSidebarFolderKey,
} from "@superset/shared/workspace-tag-folders";
import type { AppCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider/collections";
import { V2_USER_PREFERENCES_ID } from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal";

export function resolveProjectAliases(
	rows: Array<{ oldId: string; projectId: string }>,
	existingIds: Set<string>,
) {
	const candidates = new Map<string, Set<string>>();
	for (const { oldId, projectId } of rows) {
		const targets = candidates.get(oldId) ?? new Set<string>();
		targets.add(projectId);
		candidates.set(oldId, targets);
	}
	const aliases = new Map<string, string>();
	for (const [oldId, targets] of candidates) {
		if (targets.size !== 1 || existingIds.has(oldId)) continue;
		const projectId = [...targets][0];
		if (existingIds.has(projectId)) aliases.set(oldId, projectId);
	}
	return aliases;
}

export function reconcileProjectAliases(
	collections: AppCollections,
	aliases: Map<string, string>,
) {
	for (const [oldId, projectId] of aliases) {
		const project = collections.sidebarProjects.get(oldId);
		if (project) {
			if (!collections.sidebarProjects.get(projectId))
				collections.sidebarProjects.insert({ ...project, projectId });
			collections.sidebarProjects.delete(oldId);
		}
		for (const section of collections.sidebarSections.values()) {
			if (section.projectId !== oldId) continue;
			const key = parseSidebarFolderKey(section.sectionId);
			const sectionId =
				key?.projectId === oldId
					? buildSidebarFolderKey(projectId, key.tag)
					: section.sectionId;
			if (sectionId === section.sectionId) {
				collections.sidebarSections.update(sectionId, (draft) => {
					draft.projectId = projectId;
				});
			} else {
				if (!collections.sidebarSections.get(sectionId))
					collections.sidebarSections.insert({
						...section,
						projectId,
						sectionId,
					});
				collections.sidebarSections.delete(section.sectionId);
			}
		}
		for (const row of collections.workspaceLocalState.values()) {
			if (row.sidebarState.projectId !== oldId) continue;
			collections.workspaceLocalState.update(row.workspaceId, (draft) => {
				draft.sidebarState.projectId = projectId;
				const key = parseSidebarFolderKey(draft.sidebarState.sectionId);
				if (key?.projectId === oldId)
					draft.sidebarState.sectionId = buildSidebarFolderKey(
						projectId,
						key.tag,
					);
			});
		}
		for (const preset of collections.terminalPresets.values()) {
			if (!preset.projectIds?.includes(oldId)) continue;
			collections.terminalPresets.update(preset.id, (draft) => {
				draft.projectIds = [
					...new Set(
						draft.projectIds?.map((id) => (id === oldId ? projectId : id)),
					),
				];
			});
		}
		for (const row of collections.failedWorkspaceCreates.values()) {
			if (row.input.projectId !== oldId) continue;
			collections.failedWorkspaceCreates.update(row.id, (draft) => {
				if (draft.input.projectId !== null) draft.input.projectId = projectId;
			});
		}
		const prefs = collections.userPreferences.get(V2_USER_PREFERENCES_ID);
		if (prefs?.hiddenTagFolders[oldId]) {
			collections.userPreferences.update(V2_USER_PREFERENCES_ID, (draft) => {
				if (!draft.hiddenTagFolders?.[oldId]) return;
				draft.hiddenTagFolders[projectId] = [
					...new Set([
						...(draft.hiddenTagFolders[projectId] ?? []),
						...draft.hiddenTagFolders[oldId],
					]),
				];
				delete draft.hiddenTagFolders[oldId];
			});
		}
	}
}
