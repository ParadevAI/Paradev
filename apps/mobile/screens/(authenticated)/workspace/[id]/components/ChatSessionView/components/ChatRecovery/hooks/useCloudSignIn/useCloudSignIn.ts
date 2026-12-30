import { useCloudWorkspaces } from "@/hooks/useCloudWorkspaces";
import { useSession } from "@/lib/auth/client";
import { useAgentCredentials } from "@/screens/(authenticated)/hooks/useAgentCredentials";
import type { CloudSignIn } from "../../components/TurnFailureNotice";
import { cloudSignInFor } from "./utils/cloudSignInFor";

/** Who can fix a signed-out agent in a cloud workspace; undefined outside one. */
export function useCloudSignIn({
	workspaceId,
	agent,
	failedAtMs,
}: {
	/** Null when the workspace is not a cloud one or the agent is signed in. */
	workspaceId: string | null;
	agent: string | undefined;
	failedAtMs: number;
}): CloudSignIn | undefined {
	const userId = useSession().data?.user.id;
	const { workspaces, isReady } = useCloudWorkspaces();
	const row = workspaces.find((workspace) => workspace.id === workspaceId);
	const own = !!row && row.createdByUserId === userId;
	const credentials = useAgentCredentials({ enabled: own });
	if (!workspaceId) return undefined;
	if (!row) return isReady ? { by: "creator", name: null } : { by: "unknown" };
	if (own && credentials.isPending) return { by: "unknown" };
	return cloudSignInFor({
		userId,
		creator: {
			userId: row.createdByUserId,
			name: row.createdBy?.name ?? null,
		},
		credential: credentials.data?.find(
			(credential) => credential.agent === agent,
		),
		failedAtMs,
	});
}
