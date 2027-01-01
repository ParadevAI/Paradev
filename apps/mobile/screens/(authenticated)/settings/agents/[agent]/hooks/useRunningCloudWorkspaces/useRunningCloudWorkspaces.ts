import { isAwakeCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";
import { useMemo } from "react";
import { useCloudWorkspaces } from "@/hooks/useCloudWorkspaces";
import { useSandboxWakesStore } from "@/hooks/useCloudWorkspaces/stores/sandboxWakesStore";
import { useSession } from "@/lib/auth/client";

/** The cloud workspaces that run, or restart, on the viewer's agent accounts. */
export function useRunningCloudWorkspaces() {
	const userId = useSession().data?.user.id;
	const { workspaces } = useCloudWorkspaces();
	const wakes = useSandboxWakesStore((store) => store.byId);
	return useMemo(
		() =>
			workspaces.filter(
				(row) =>
					row.createdByUserId === userId &&
					(isAwakeCloudWorkspaceStatus(row.status) || row.id in wakes),
			),
		[workspaces, userId, wakes],
	);
}
