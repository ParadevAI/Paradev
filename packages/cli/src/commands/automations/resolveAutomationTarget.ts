import { CLIError } from "@superset/cli-framework";
import { getHostId } from "@superset/shared/host-info";
import type { ApiClient } from "../../lib/api-client";
import { checkLocalHostHealth, type HostHealth } from "../../lib/host/health";
import { REMOTE_ACCESS_HINT } from "../../lib/host/remote-access";
import { resolveHostTarget } from "../../lib/host-target";
import { findWorkspaceOnHost } from "../../lib/host-workspaces";

/**
 * The cloud scheduler routes a run by the `targetHostId` + `v2ProjectId`
 * stored on the automation row — it cannot see host-owned data. The
 * workspace or project must exist on the target host (`--host`, else this
 * machine). No workspace and no project = session mode: each run creates a
 * project-less session workspace.
 */
export async function resolveAutomationTarget(args: {
	organizationId: string;
	userJwt: string;
	api: ApiClient;
	hostId?: string;
	workspaceId?: string;
	projectId?: string;
	checkLocalHost?: (organizationId: string) => Promise<HostHealth | null>;
}): Promise<{ targetHostId: string; v2ProjectId: string | null }> {
	const targetHostId = args.hostId ?? getHostId();

	if (targetHostId === getHostId()) {
		const checkLocalHost = args.checkLocalHost ?? checkLocalHostHealth;
		const health = await checkLocalHost(args.organizationId);
		if (health?.relayEnabled === false) {
			throw new CLIError(
				"Remote Access is off for this machine, so automations can't run on it",
				`${REMOTE_ACCESS_HINT}, or use --cloud`,
			);
		}
	}

	// The cloud rejects automations whose target host has no v2Hosts row
	// (the host-service registers one at startup, and that registration can
	// fail silently — issue #6415). Catch it here, where the user can act
	// on it, instead of surfacing a bare 404 from the API. This guards
	// every mode, including session mode, which needs no other cloud data.
	const hosts = await args.api.host.list.query({
		organizationId: args.organizationId,
		presence: false,
	});
	if (!hosts.some((host) => host.id === targetHostId)) {
		throw new CLIError(
			args.hostId
				? `Host ${targetHostId} is not registered in this organization`
				: `This machine (host ${targetHostId}) isn't registered with the cloud`,
			args.hostId
				? "Run: paradev hosts list"
				: "Restart the host service (paradev stop && paradev start), then check: paradev hosts list",
		);
	}

	if (args.workspaceId) {
		const { workspace } = await findWorkspaceOnHost(
			{
				organizationId: args.organizationId,
				userJwt: args.userJwt,
				api: args.api,
				hostId: targetHostId,
			},
			args.workspaceId,
		);
		if (!workspace) {
			throw new CLIError(
				`Workspace not found on host ${targetHostId}: ${args.workspaceId}`,
				"Pass --host <id> if it lives on another machine",
			);
		}
		if (args.projectId && args.projectId !== workspace.projectId) {
			throw new CLIError(
				"--project does not match the workspace's project",
				workspace.projectId === null
					? `Workspace ${args.workspaceId} is a session (no project)`
					: `Workspace ${args.workspaceId} belongs to project ${workspace.projectId}`,
			);
		}
		return { targetHostId, v2ProjectId: workspace.projectId };
	}

	if (!args.projectId) {
		// Session mode: the host verifies nothing project-side; runs call
		// workspaces.createSession.
		return { targetHostId, v2ProjectId: null };
	}
	const target = await resolveHostTarget({
		requestedHostId: targetHostId,
		organizationId: args.organizationId,
		userJwt: args.userJwt,
		api: args.api,
	});
	const projects = await target.client.project.list.query();
	if (!projects.some((project) => project.id === args.projectId)) {
		throw new CLIError(
			`Project ${args.projectId} is not set up on host ${targetHostId}`,
			"Run: paradev projects list",
		);
	}
	return { targetHostId, v2ProjectId: args.projectId };
}
