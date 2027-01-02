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
	const { workspaces } = useCloudWorkspaces();
	const row = workspaces.find((workspace) => workspace.id === workspaceId);
	const checkCredentials =
		!!agent && !!userId && row?.createdByUserId === userId;
	const credentials = useAgentCredentials({ enabled: checkCredentials });
	if (!workspaceId) return undefined;
	if (!row || (checkCredentials && credentials.isPending))
		return { by: "unknown" };
	if (checkCredentials && !credentials.data)
		return { by: "viewer", state: "unchecked" };
	return cloudSignInFor({
		managed: !!agent,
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
