import { mcpAllows } from "@superset/shared/project-config";
import type { WorkspaceHostTarget } from "renderer/hooks/host-service/useWorkspaceHostUrl";
import type { PluginAccess } from "./TranscriptPluginsProvider";

export function workspacePluginAccess(
	target: WorkspaceHostTarget,
	ownerId: string | null | undefined,
	viewerId: string | undefined,
): PluginAccess {
	if (target.status !== "ready") return "pending";
	if (target.kind !== "sandbox") return "self";
	if (!viewerId || ownerId === undefined) return "pending";
	return ownerId === viewerId ? "self" : "owner";
}

export function environmentBlocks(
	allowlist: readonly string[] | null,
	name: string,
	marketplace?: string,
) {
	if (allowlist === null) return false;
	if (marketplace) return !mcpAllows(allowlist, { name, marketplace });
	return !allowlist.some((entry) => entry.startsWith(`${name}@`));
}
