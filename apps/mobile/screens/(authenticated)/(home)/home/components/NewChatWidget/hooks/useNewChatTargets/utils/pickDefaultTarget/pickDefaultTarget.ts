import { compareDesc } from "date-fns";
import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";
import type { NewChatTarget } from "../../useNewChatTargets";

export interface PickDefaultTargetInput {
	targets: NewChatTarget[];
	persistedTargetKey: string | null;
	workspaces: Pick<HostWorkspaceItem, "projectId" | "hostId" | "updatedAt">[];
	/** Stored preferences and filters are read back. */
	hydrated: boolean;
	/** A host in scope has not answered its project list yet. */
	listsPending: boolean;
}

/**
 * The last used target, else the most recently updated workspace's target.
 * Null until storage is read back and every host in scope has listed its
 * projects: the persisted pick may live on a host that has not answered,
 * and defaulting first would send to another place.
 */
export function pickDefaultTarget({
	targets,
	persistedTargetKey,
	workspaces,
	hydrated,
	listsPending,
}: PickDefaultTargetInput): NewChatTarget | null {
	if (targets.length === 0 || !hydrated || listsPending) return null;

	const persisted = targets.find((target) => target.key === persistedTargetKey);
	if (persisted) return persisted;

	const sortedWorkspaces = [...workspaces].sort((a, b) =>
		compareDesc(a.updatedAt, b.updatedAt),
	);
	for (const workspace of sortedWorkspaces) {
		const match =
			targets.find(
				(target) =>
					target.projectId === workspace.projectId &&
					target.machineId === workspace.hostId,
			) ?? targets.find((target) => target.projectId === workspace.projectId);
		if (match) return match;
	}
	return targets[0] ?? null;
}
