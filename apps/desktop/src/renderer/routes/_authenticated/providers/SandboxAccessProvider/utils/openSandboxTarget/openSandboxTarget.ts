import { isLiveCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";

export interface SandboxTarget {
	/** The cloud workspace's id, which is also its host address key. */
	workspaceId: string;
	organizationId: string;
	url: string;
	/** The gate address of the workspace's desktop stream, ticketed separately. */
	desktopUrl: string | null;
	provisioning?: boolean;
}

export function openSandboxTarget({
	row,
	url,
	organizationId,
	ticketHeld,
}: {
	row: { id: string; status: string };
	url: string;
	organizationId: string;
	ticketHeld: boolean;
}): SandboxTarget | null {
	const provisioning = row.status === "provisioning";
	if (!ticketHeld || !(provisioning || isLiveCloudWorkspaceStatus(row.status)))
		return null;
	return {
		workspaceId: row.id,
		organizationId,
		url,
		desktopUrl: url,
		provisioning,
	};
}
