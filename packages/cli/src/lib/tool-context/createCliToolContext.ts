import { CLIError } from "@superset/cli-framework";
import type { ToolContext } from "@superset/tools";
import type { CliContext } from "../command";
import { readRelayPresence } from "../host/presence";
import { type HostFlags, resolveHostTarget } from "../host-target";
import {
	type ResolvedWorkspaceTarget,
	resolveWorkspaceTarget,
} from "../host-workspaces";
import { asToolHostClient } from "./asToolHostClient";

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
	extras: Pick<ToolContext, "signal" | "realtime"> = {},
): CliToolContext {
	const requireOrganization = () => {
		const organizationId = ctx.config.organizationId;
		if (!organizationId) {
			throw new CLIError("No active organization", "Run: paradev auth login");
		}
		return organizationId;
	};
	const targets = new Map<string, Promise<ResolvedWorkspaceTarget>>();
	const workspaceTarget = (workspaceId: string, hostId?: string) => {
		const key = `${hostId ?? ""}:${workspaceId}`;
		let target = targets.get(key);
		if (!target) {
			target = resolveWorkspaceTarget(
				{
					organizationId: requireOrganization(),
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
		get organizationId() {
			return requireOrganization();
		},
		api: ctx.api,
		...(ctx.bearer
			? {
					hostPresence: (hostIds: string[]) =>
						readRelayPresence({
							api: ctx.api,
							bearer: ctx.bearer,
							organizationId: requireOrganization(),
							hostIds,
						}),
				}
			: {}),
		...extras,
		workspaceTarget,
		workspaceHost: async (workspaceId, hostId) =>
			asToolHostClient(
				(await workspaceTarget(workspaceId, hostId)).target.client,
			),
		host: async (hostId) =>
			asToolHostClient(
				(
					await resolveHostTarget({
						requestedHostId: hostId,
						organizationId: requireOrganization(),
						userJwt: ctx.bearer,
						api: ctx.api,
					})
				).client,
			),
	};
}
