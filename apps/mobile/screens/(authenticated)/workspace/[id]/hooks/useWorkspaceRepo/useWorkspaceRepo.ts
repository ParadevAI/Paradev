import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useHostProjects } from "@/hooks/useHostProjects";
import { useWorkspaceHost } from "@/hooks/useWorkspaceHost";
import { useWorkspaceHostUrl } from "../useWorkspaceHostUrl";

/**
 * The GitHub coordinates behind a workspace. Projects are local to the host, so
 * the owner and repo come from the project rather than from anything cloud-side.
 */
export function useWorkspaceRepo(workspaceId: string | null): {
	owner: string | null;
	repo: string | null;
	/** The project is known and is not on GitHub, unlike one that could not be read. */
	hasNoRepo: boolean;
	isResolving: boolean;
	retry: () => Promise<unknown>;
} {
	const { workspace, host } = useWorkspaceHost(workspaceId);
	const { isResolving, retryHost } = useWorkspaceHostUrl(workspaceId);
	const queryClient = useQueryClient();
	const { projects, isReady } = useHostProjects(
		host
			? {
					organizationId: host.organizationId,
					machineId: host.machineId,
					isOnline: host.isOnline,
				}
			: null,
	);
	const project = workspace
		? projects.find((item) => item.id === workspace.projectId)
		: undefined;
	const retry = useCallback(
		() =>
			Promise.allSettled([
				retryHost(),
				queryClient.refetchQueries({
					queryKey: ["host-service", "projects", "list"],
				}),
			]),
		[retryHost, queryClient],
	);
	const owner = project?.repoOwner ?? null;
	const repo = project?.repoName ?? null;
	return {
		owner,
		repo,
		hasNoRepo: project !== undefined && (owner === null || repo === null),
		isResolving: isResolving || !isReady,
		retry,
	};
}
