import { turnChangeTotals } from "@superset/chat/core";
import { useMemo } from "react";
import { hostReadStatus } from "../../utils/hostReadStatus";
import { type ChatTurn, useTurnChanges } from "../useTurnChanges";
import {
	type ChangesetFile,
	useWorkspaceChangeset,
	type WorkspaceChangesetResult,
} from "../useWorkspaceChangeset";
import { useWorkspaceHostUrl } from "../useWorkspaceHostUrl";

export type ChangesetResult = Pick<
	WorkspaceChangesetResult,
	"files" | "additions" | "deletions" | "hostUrl" | "status" | "refetch"
>;

/** The whole workspace's changes, or only what one turn changed. */
export function useChangeset(
	workspaceId: string | null,
	turn: ChatTurn | null,
	options?: { staleTime?: number },
): ChangesetResult {
	const workspace = useWorkspaceChangeset(turn ? null : workspaceId, options);
	const { hostUrl, isResolving, retryHost } = useWorkspaceHostUrl(workspaceId);
	const { data, errorUpdatedAt, refetch } = useTurnChanges({
		workspaceId,
		hostUrl,
		turn,
		reader: "review",
	});
	const files = useMemo<ChangesetFile[]>(
		() =>
			(data?.files ?? []).map((file) => ({
				...file,
				isBinary: file.additions === null,
				source: "commit",
				range: { fromHash: data?.before ?? "", commitHash: data?.after ?? "" },
			})),
		[data],
	);
	if (!turn) return workspace;
	const totals = turnChangeTotals(data);
	return {
		files,
		additions: totals?.additions ?? 0,
		deletions: totals?.deletions ?? 0,
		hostUrl,
		status: hostReadStatus({
			hostUrl,
			isResolving,
			hasData: data !== undefined,
			hasFailed: errorUpdatedAt > 0,
		}),
		refetch: hostUrl === null ? retryHost : refetch,
	};
}
