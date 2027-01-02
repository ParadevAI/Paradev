import { rawErrorMessage } from "@superset/i18n/errors";
import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import { sandboxHostUrlFor } from "@/lib/sandbox-access";
import { apiClient } from "@/lib/trpc/client";

/** Hands the saved sign-in to a running workspace, so an agent started next uses it. */
export async function applySignIn(workspaceId: string): Promise<void> {
	await apiClient.cloudWorkspace.applySignIns.mutate(
		{ id: workspaceId },
		{ context: { skipBatch: true } },
	);
	const hostUrl = sandboxHostUrlFor(workspaceId);
	if (!hostUrl) return;
	// The workspace prefers a desktop-added account until it reads that it expired.
	await getHostServiceClientByUrl(hostUrl)
		.agentRouter.accounts.query()
		.catch((error: unknown) =>
			console.warn(
				"[agent-accounts] The workspace did not re-read its accounts:",
				rawErrorMessage(error),
			),
		);
}
