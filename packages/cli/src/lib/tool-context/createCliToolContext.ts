import { CLIError } from "@superset/cli-framework";
import type { ToolContext } from "@superset/tools";
import type { CliContext } from "../command";
import { type HostFlags, resolveHostTarget } from "../host-target";
import {
	type ResolvedWorkspaceTarget,
	resolveWorkspaceTarget,
} from "../host-workspaces";

export interface CliToolContext extends ToolContext {
	/** The workspace's resolved host, cached so a command and its operation share one lookup. */
	workspaceTarget(
		workspaceId: string,
		hostId?: string,
	): Promise<ResolvedWorkspaceTarget>;
}

export function createCliToolContext(
	ctx: CliContext,
	flags: HostFlags,
): CliToolContext {
	const organizationId = ctx.config.organizationId;
	if (!organizationId) {
		throw new CLIError("No active organization", "Run: paradev auth login");
	}
	const targets = new Map<string, Promise<ResolvedWorkspaceTarget>>();
	const workspaceTarget = (workspaceId: string, hostId?: string) => {
		const key = `${hostId ?? ""}:${workspaceId}`;
		let target = targets.get(key);
		if (!target) {
			target = resolveWorkspaceTarget(
				{
					organizationId,
					userJwt: ctx.bearer,
					api: ctx.api,
					...(hostId ? { host: hostId } : flags),
				},
				workspaceId,
			);
			targets.set(key, target);
		}
		return target;
	};

	return {
		organizationId,
		api: ctx.api,
		workspaceTarget,
		workspaceHost: async (workspaceId, hostId) =>
			(await workspaceTarget(workspaceId, hostId)).target.client,
		host: async (hostId) =>
			(
				await resolveHostTarget({
					requestedHostId: hostId,
					organizationId,
					userJwt: ctx.bearer,
					api: ctx.api,
				})
			).client,
	};
}
