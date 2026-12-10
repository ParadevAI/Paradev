import {
	createSandboxAccess,
	type SandboxGrant,
} from "@superset/shared/sandbox/access";
import { SANDBOX_PORTS } from "@superset/shared/sandbox/contract";
import { sandboxGateUrl } from "@superset/shared/sandbox/gate";
import {
	closeEventBus,
	reconnectEventBusIfDown,
} from "@superset/workspace-client";
import { apiTrpcClient } from "renderer/lib/api-trpc-client";
import { setHostServiceSecret } from "renderer/lib/host-service-auth";
import { electronTrpcClient } from "renderer/lib/trpc-client";

export interface SandboxAccess extends SandboxGrant {
	desktopUrl: string;
	desktopToken: string;
	agentsToRestart: string[];
}

export const sandboxAccess = createSandboxAccess<SandboxAccess>(
	async (workspaceId, wake) => {
		const granted = await apiTrpcClient.cloudWorkspace.access.mutate(
			{ id: workspaceId, wake },
			{ context: { skipBatch: wake } },
		);
		return {
			url: granted.url,
			token: granted.token,
			desktopUrl: granted.desktop.url,
			desktopToken: granted.desktop.token,
			expiresAt: new Date(granted.expiresAt).getTime(),
			agentsToRestart: granted.agentsToRestart,
		};
	},
	{
		onGrant: async (grant) => {
			setHostServiceSecret(grant.url, grant.token);
			setHostServiceSecret(grant.desktopUrl, grant.desktopToken);
			reconnectEventBusIfDown(grant.url);
			await electronTrpcClient.portForwards.setHostToken
				.mutate({ hostUrl: grant.url, token: grant.token })
				.catch((err) => {
					console.warn("[sandbox] failed to hand gate ticket to main:", err);
				});
		},
		onRevoke: closeEventBus,
	},
);

export function cloudHostUrl(gateOrigin: string, workspaceId: string): string {
	return sandboxGateUrl(gateOrigin, workspaceId, SANDBOX_PORTS.hostService);
}
