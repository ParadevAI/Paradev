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
