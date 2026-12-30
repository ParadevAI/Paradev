import { useMemo } from "react";
import { useCloudWorkspaces } from "@/hooks/useCloudWorkspaces";
import { useSession } from "@/lib/auth/client";

/** The awake cloud workspaces that run on the viewer's agent accounts. */
export function useRunningCloudWorkspaces() {
	const userId = useSession().data?.user.id;
	const { workspaces } = useCloudWorkspaces();
	return useMemo(
		() =>
			workspaces.filter(
				(row) => row.status === "awake" && row.createdByUserId === userId,
			),
		[workspaces, userId],
	);
}
