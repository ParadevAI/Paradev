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

/**
 * The open workspace at its gate address before its ticket arrives, so it
 * mounts from its row and each pane waits for the box. A row still being made
 * is addressable only by the client whose create holds its ticket.
 */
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
	if (!isLiveCloudWorkspaceStatus(row.status) && !(provisioning && ticketHeld))
		return null;
	return {
		workspaceId: row.id,
		organizationId,
		url,
		desktopUrl: null,
		provisioning,
	};
}
