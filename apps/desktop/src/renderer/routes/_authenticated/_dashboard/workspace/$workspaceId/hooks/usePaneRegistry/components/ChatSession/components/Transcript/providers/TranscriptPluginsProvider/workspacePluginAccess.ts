import { DEFAULT_MARKETPLACE } from "@superset/shared/plugins";
import { mcpAllows } from "@superset/shared/project-config";
import type { WorkspaceHostTarget } from "renderer/hooks/host-service/useWorkspaceHostUrl";
import type { PluginAccess } from "./TranscriptPluginsProvider";

export function workspacePluginAccess(
	target: WorkspaceHostTarget,
	ownerId: string | null | undefined,
	viewerId: string | undefined,
	policyAvailable: boolean,
): PluginAccess {
	if (target.status !== "ready") return "pending";
	if (target.kind !== "sandbox") return "self";
	if (!viewerId || ownerId === undefined) return "pending";
	if (ownerId !== viewerId) return "owner";
	return policyAvailable ? "self" : "pending";
}

export function environmentBlocks(
	allowlist: readonly string[] | null,
	name: string,
	marketplace = DEFAULT_MARKETPLACE,
) {
	return !mcpAllows(allowlist, { name, marketplace });
}
