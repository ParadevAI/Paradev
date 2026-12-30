import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import {
	type HostReadStatus,
	hostReadStatus,
} from "../../utils/hostReadStatus";
import { useWorkspaceHostUrl } from "../useWorkspaceHostUrl";

const HISTORY_REFETCH_MS = 60_000;

export interface WorkspacePullRequest {
	/** Stable row key; the host rows have no client-facing id. */
	key: string;
	repoOwner: string;
	repoName: string;
	prNumber: number;
	url: string;
	title: string;
	state: "open" | "draft" | "merged" | "closed" | "queued";
	isDraft: boolean;
	headBranch: string;
	mergedAt: Date | null;
	linkedAt: number;
	/** The PR on the workspace's current branch — what the sidebar calls linked. */
	isCurrent: boolean;
}

export function getWorkspacePullRequestsQueryKey(workspaceId: string | null) {
	return ["workspace-pull-request-history", workspaceId] as const;
}

/**
 * Every pull request this workspace has ever been linked to, straight from
 * the host's append-only history — current one first, then newest link
 * first. The host is the thing that watches the branch, so this needs no
 * cloud GitHub integration and no branch reconstruction.
 */
export function useWorkspacePullRequestHistory(workspaceId: string | null): {
	pullRequests: WorkspacePullRequest[];
	status: HostReadStatus;
	refetch: () => Promise<unknown>;
} {
	const { hostUrl, isResolving, retryHost } = useWorkspaceHostUrl(workspaceId);

	const query = useQuery({
		queryKey: getWorkspacePullRequestsQueryKey(workspaceId),
		enabled: hostUrl !== null && workspaceId !== null,
		refetchInterval: HISTORY_REFETCH_MS,
		staleTime: 30_000,
		networkMode: "always" as const,
		queryFn: async () => {
			if (!hostUrl || !workspaceId) return [];
			const result = await getHostServiceClientByUrl(
				hostUrl,
			).pullRequests.historyByWorkspaces.query({
				workspaceIds: [workspaceId],
			});
			return result.workspaces[0]?.pullRequests ?? [];
		},
	});

	const pullRequests = useMemo(
		() =>
			(query.data ?? []).map(
				(entry): WorkspacePullRequest => ({
					key: `${entry.repoOwner}/${entry.repoName}#${entry.number}`,
					repoOwner: entry.repoOwner,
					repoName: entry.repoName,
					prNumber: entry.number,
					url: entry.url,
					title: entry.title,
					state: entry.state,
					isDraft: entry.isDraft,
					headBranch: entry.headBranch,
					mergedAt: entry.mergedAt ? new Date(entry.mergedAt) : null,
					linkedAt: entry.linkedAt,
					isCurrent: entry.isCurrent,
				}),
			),
		[query.data],
	);
	return {
		pullRequests,
		status: hostReadStatus({
			hostUrl,
			isResolving,
			hasData: query.data !== undefined,
			hasFailed: query.errorUpdatedAt > 0,
		}),
		refetch: hostUrl === null ? retryHost : query.refetch,
	};
}

/** The rows alone, for surfaces that show nothing until there is a pull request. */
export function useWorkspacePullRequests(
	workspaceId: string | null,
): WorkspacePullRequest[] {
	return useWorkspacePullRequestHistory(workspaceId).pullRequests;
}

/**
 * The currently linked pull request only. Surfaces with room for one PR
 * (Files Changed's share/open actions) must never point at a historical PR
 * from a branch the workspace has moved past.
 */
export function useWorkspacePullRequest(
	workspaceId: string | null,
): WorkspacePullRequest | null {
	return (
		useWorkspacePullRequests(workspaceId).find((entry) => entry.isCurrent) ??
		null
	);
}
