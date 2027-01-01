import { isManualSignIn } from "@superset/shared/agent-credentials";
import type { AgentCredential } from "@/screens/(authenticated)/hooks/useAgentCredentials";
import type { CloudSignIn } from "../../../../components/TurnFailureNotice";

export function cloudSignInFor({
	userId,
	creator,
	credential,
	failedAtMs,
}: {
	userId: string | undefined;
	creator: { userId: string | null; name: string | null };
	/** The viewer's own sign-in for the agent. */
	credential: Pick<AgentCredential, "provider" | "updatedAt"> | undefined;
	failedAtMs: number;
}): CloudSignIn {
	if (!userId || creator.userId !== userId) {
		return { by: "creator", name: creator.name };
	}
	if (credential && isManualSignIn(credential)) {
		return { by: "viewer", state: "manual" };
	}
	const renewed = !!credential && credential.updatedAt.getTime() > failedAtMs;
	return { by: "viewer", state: renewed ? "renewed" : "needed" };
}
