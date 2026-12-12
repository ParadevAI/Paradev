import { isLiveCloudWorkspaceStatus } from "../cloud-workspace-status";
import { SANDBOX_PORTS } from "./contract";

export function sandboxGateHostLabel(
	workspaceId: string,
	port: number,
): string {
	return `${workspaceId}-${port}`;
}

/**
 * The client-facing URL for a workspace's port. `origin` is the gate with a
 * `*` where the per-workspace label goes (`https://*.sandbox.example.com`);
 * an origin without one — a local `wrangler dev` — serves every workspace.
 */
export function sandboxGateUrl(
	origin: string,
	workspaceId: string,
	port: number,
): string {
	return origin.replace("*", sandboxGateHostLabel(workspaceId, port));
}

export function sandboxHostUrl(
	gateOrigin: string,
	workspaceId: string,
): string {
	return sandboxGateUrl(gateOrigin, workspaceId, SANDBOX_PORTS.hostService);
}

export interface OpenSandboxTarget {
	/** The cloud workspace's id, which is also its host address key. */
	workspaceId: string;
	organizationId: string;
	url: string;
	provisioning: boolean;
}

/** The open workspace at its gate URL, before any address answers: only once its requests wait for a ticket. */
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
}): OpenSandboxTarget | null {
	const provisioning = row.status === "provisioning";
	if (!ticketHeld || !(provisioning || isLiveCloudWorkspaceStatus(row.status)))
		return null;
	return { workspaceId: row.id, organizationId, url, provisioning };
}
