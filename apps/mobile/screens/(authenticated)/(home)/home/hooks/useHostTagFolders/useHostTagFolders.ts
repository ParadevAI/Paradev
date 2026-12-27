import type { TagFolderSettingInput } from "@superset/shared/workspace-tag-folders";
import { type UseQueryResult, useQueries } from "@tanstack/react-query";
import { useCallback } from "react";
import { navigationQueryOptions } from "@/hooks/navigationQueryOptions";
import type { WorkspacesHost } from "@/hooks/useHostWorkspaces";
import { useIsScreenVisible } from "@/hooks/useIsScreenVisible";
import { useSameMap } from "@/hooks/useSameMap";
import { useStableHosts } from "@/hooks/useStableHosts";
import {
	getHostServiceClientByUrl,
	hostServiceUrl,
} from "@/lib/host-service/client";

import { hostTagFoldersQueryKey } from "./hostTagFoldersQueryKey";

const TAG_FOLDERS_REFETCH_INTERVAL_MS = 30_000;

const NO_SETTINGS: TagFolderSettingInput[] = [];

type TagFolderRows = Awaited<
	ReturnType<
		ReturnType<typeof getHostServiceClientByUrl>["tagFolders"]["list"]["query"]
	>
>;

/**
 * The folder names, colors and order desktop saved on each host, by machine
 * id. A host that cannot answer leaves folders named by their tag, in tag
 * order.
 */
export function useHostTagFolders(
	hosts: readonly WorkspacesHost[],
): Map<string, TagFolderSettingInput[]> {
	const stableHosts = useStableHosts(hosts);
	const polling = useIsScreenVisible();

	const combine = useCallback(
		(results: UseQueryResult<TagFolderRows>[]) => {
			const byHost = new Map<string, TagFolderSettingInput[]>();
			stableHosts.forEach((host, index) => {
				byHost.set(
					host.machineId,
					results[index]?.data?.map(({ scope, ...setting }) => ({
						projectId: scope,
						...setting,
					})) ?? NO_SETTINGS,
				);
			});
			return byHost;
		},
		[stableHosts],
	);

	const byHost = useQueries({
		queries: stableHosts.map((host) => {
			const hostUrl = hostServiceUrl(host.organizationId, host.machineId);
			return {
				queryKey: hostTagFoldersQueryKey(host.machineId, host.organizationId),
				enabled: host.isOnline && polling,
				...navigationQueryOptions,
				refetchInterval: TAG_FOLDERS_REFETCH_INTERVAL_MS,
				networkMode: "always" as const,
				retry: 1,
				queryFn: () =>
					getHostServiceClientByUrl(hostUrl).tagFolders.list.query(),
			};
		}),
		combine,
	});
	return useSameMap(byHost);
}
