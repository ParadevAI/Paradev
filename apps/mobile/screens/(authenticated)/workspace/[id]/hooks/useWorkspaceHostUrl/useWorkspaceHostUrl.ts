import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useOrgHosts } from "@/hooks/useOrgHosts";
import { useWorkspaceHost } from "@/hooks/useWorkspaceHost";
import { hostServiceUrl } from "@/lib/host-service/client";
import { useRefreshHostsPresence } from "@/screens/(authenticated)/(home)/home/hooks/useRefreshHostsPresence";

export interface WorkspaceHostUrl {
	hostUrl: string | null;
	/** The host is not known yet. False with a null `hostUrl` means it could not be reached. */
	isResolving: boolean;
	retryHost: () => Promise<unknown>;
}

export function useWorkspaceHostUrl(
	workspaceId: string | null,
): WorkspaceHostUrl {
	const { host, isResolving, sandboxUnreachable, retrySandbox } =
		useWorkspaceHost(workspaceId);
	const { presenceStatus } = useOrgHosts();
	const queryClient = useQueryClient();
	const refreshPresence = useRefreshHostsPresence();

	const hostUrl =
		host?.isOnline === true
			? hostServiceUrl(host.organizationId, host.machineId)
			: null;

	const retryHost = useCallback(() => {
		retrySandbox();
		return Promise.allSettled([
			queryClient.refetchQueries({ queryKey: ["cloud", "host", "roster"] }),
			refreshPresence(),
			queryClient.refetchQueries({
				queryKey: ["host-service", "workspaces", "list"],
			}),
		]);
	}, [retrySandbox, refreshPresence, queryClient]);

	return {
		hostUrl,
		isResolving:
			hostUrl === null &&
			((isResolving && !sandboxUnreachable) || presenceStatus === "pending"),
		retryHost,
	};
}
