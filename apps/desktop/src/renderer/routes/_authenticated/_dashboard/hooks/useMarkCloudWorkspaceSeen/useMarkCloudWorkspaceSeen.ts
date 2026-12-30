import { useEffect } from "react";
import type { CloudWorkspaceRow } from "renderer/hooks/useCloudWorkspaces";
import { useNotificationStore } from "renderer/stores/notifications";

/** Every route that shows a cloud workspace calls this, so opening it from anywhere clears its finished mark. */
export function useMarkCloudWorkspaceSeen(
	row: Pick<CloudWorkspaceRow, "id" | "agentStatusAt"> | null | undefined,
) {
	const markWorkspaceSeen = useNotificationStore(
		(state) => state.markWorkspaceSeen,
	);
	const workspaceId = row?.id;
	const reportedAt = row?.agentStatusAt?.getTime();
	useEffect(() => {
		if (workspaceId !== undefined && reportedAt !== undefined) {
			markWorkspaceSeen(workspaceId, reportedAt);
		}
	}, [workspaceId, reportedAt, markWorkspaceSeen]);
}
