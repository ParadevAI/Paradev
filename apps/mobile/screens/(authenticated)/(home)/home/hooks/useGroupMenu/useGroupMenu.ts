import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { prompt } from "@superset/alert-prompt";
import { normalizeWorkspaceTags } from "@superset/shared/workspace-tags";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { Alert } from "react-native";
import {
	type CloudWorkspaceRow,
	getCloudWorkspacesQueryKey,
} from "@/hooks/useCloudWorkspaces";
import { useSession } from "@/lib/auth/client";
import { apiClient } from "@/lib/trpc/client";
import type { FolderHeaderMenuProps } from "../../components/FolderSectionHeader/components/FolderHeaderMenu";
import type { HomeListItem } from "../../types";
import type { TagFolderActions } from "../useTagFolderActions";

const CLOUD_LIST_KEY = ["cloud", "cloudWorkspace", "list"];

type FolderHeader = Extract<HomeListItem, { kind: "folderHeader" }>;
export type GroupMenu = Omit<FolderHeaderMenuProps, "color">;

/**
 * One menu for a group wherever its workspaces live. A name or color is
 * saved on every online host that has the project. Delete untags the
 * group's workspaces: a host's through the host, Cloud's through the API.
 */
export function useGroupMenu(
	folderActionsFor: (machineId: string) => TagFolderActions | null,
): (header: FolderHeader) => GroupMenu | undefined {
	const { i18n } = useLingui();
	const queryClient = useQueryClient();
	const { data: session } = useSession();
	const organizationId = session?.session?.activeOrganizationId ?? null;

	const untagCloudRows = useCallback(
		async (tag: string, rows: readonly CloudWorkspaceRow[]) => {
			const next = new Map(
				rows.flatMap((row) => {
					const tags = normalizeWorkspaceTags(row.tags);
					return tags.includes(tag)
						? [[row.id, tags.filter((other) => other !== tag)] as const]
						: [];
				}),
			);
			if (next.size === 0) return;
			await queryClient.cancelQueries({ queryKey: CLOUD_LIST_KEY });
			queryClient.setQueryData<CloudWorkspaceRow[]>(
				getCloudWorkspacesQueryKey(organizationId),
				(listed) =>
					listed?.map((row) => {
						const tags = next.get(row.id);
						return tags ? { ...row, tags } : row;
					}),
			);
			try {
				await Promise.all(
					[...next].map(([id, tags]) =>
						apiClient.cloudWorkspace.setTags.mutate({ id, tags }),
					),
				);
			} catch {
				Alert.alert(i18n._(msg({ message: "Couldn't delete the group" })));
			} finally {
				void queryClient.invalidateQueries({ queryKey: CLOUD_LIST_KEY });
			}
		},
		[i18n, organizationId, queryClient],
	);

	return useCallback(
		({ folder, parts }) => {
			const hosts = parts.hosts.flatMap((part) => {
				const actions = part.offline ? null : folderActionsFor(part.machineId);
				return actions ? [{ ...part, actions }] : [];
			});
			const settings = new Map<
				string,
				{ projectId: string | null; actions: TagFolderActions }
			>(hosts.map((host) => [host.machineId, host]));
			const cloudSettings = parts.cloud?.settings;
			if (cloudSettings && !settings.has(cloudSettings.machineId)) {
				const actions = folderActionsFor(cloudSettings.machineId);
				if (actions) {
					settings.set(cloudSettings.machineId, {
						projectId: cloudSettings.projectId,
						actions,
					});
				}
			}
			if (hosts.length === 0 && !parts.cloud) return undefined;

			const save = (
				patch: { displayName?: string; color?: string | null },
				failed: string,
			) =>
				Promise.all(
					[...settings.values()].map(({ actions, projectId }) =>
						actions.writeFolderSetting(projectId, folder.tag, patch),
					),
				).catch(() => Alert.alert(failed));

			return {
				onRename:
					settings.size > 0
						? async () => {
								const name = (
									await prompt({
										title: i18n._(msg({ message: "Rename group" })),
										defaultValue: folder.name,
										confirmText: i18n._(msg({ message: "Rename" })),
										selectText: true,
									})
								)?.trim();
								if (!name || name === folder.name) return;
								void save(
									{ displayName: name },
									i18n._(msg({ message: "Couldn't rename the group" })),
								);
							}
						: undefined,
				onSetColor:
					settings.size > 0
						? (color) =>
								void save(
									{ color },
									i18n._(msg({ message: "Couldn't change the group color" })),
								)
						: undefined,
				onDelete: () => {
					for (const host of hosts) {
						void host.actions.deleteFolder(
							host.projectId,
							folder.tag,
							host.workspaces,
						);
					}
					if (parts.cloud) void untagCloudRows(folder.tag, parts.cloud.rows);
				},
			};
		},
		[folderActionsFor, i18n, untagCloudRows],
	);
}
