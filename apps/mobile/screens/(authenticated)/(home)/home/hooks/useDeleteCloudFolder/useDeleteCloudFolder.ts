import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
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

const LIST_KEY = ["cloud", "cloudWorkspace", "list"];

/**
 * Deleting a Cloud group untags every row that carries it. A cloud row's
 * tags live on the API, so the rows stay, ungrouped, and no host is asked.
 */
export function useDeleteCloudFolder() {
	const { i18n } = useLingui();
	const queryClient = useQueryClient();
	const { data: session } = useSession();
	const organizationId = session?.session?.activeOrganizationId ?? null;

	return useCallback(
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
			await queryClient.cancelQueries({ queryKey: LIST_KEY });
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
				void queryClient.invalidateQueries({ queryKey: LIST_KEY });
			}
		},
		[i18n, organizationId, queryClient],
	);
}
