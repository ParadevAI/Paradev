import type { PendingCloudAgentLaunch } from "@superset/shared/cloud-agent-launch";

export interface PendingLaunchHostClient {
	sandbox: {
		pendingLaunch: {
			query(input: {
				workspaceId: string;
			}): Promise<PendingCloudAgentLaunch | null>;
		};
	};
}

export function fetchPendingCloudLaunch(
	client: PendingLaunchHostClient,
	workspaceId: string,
): Promise<PendingCloudAgentLaunch | null> {
	return client.sandbox.pendingLaunch.query({ workspaceId });
}
