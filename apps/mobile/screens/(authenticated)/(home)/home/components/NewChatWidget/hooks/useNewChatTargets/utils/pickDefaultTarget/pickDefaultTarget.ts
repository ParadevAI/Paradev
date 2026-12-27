import { compareDesc } from "date-fns";
import type { NewChatTarget } from "../../useNewChatTargets";

/**
 * The project a place opens on before the user has picked one there: the
 * project of its most recently updated workspace, else its first row.
 */
export function pickDefaultTarget({
	targets,
	workspaces,
}: {
	targets: readonly NewChatTarget[];
	workspaces: readonly {
		placeId: string;
		projectId: string | null;
		updatedAt: Date;
	}[];
}): NewChatTarget | null {
	const recent = [...workspaces].sort((a, b) =>
		compareDesc(a.updatedAt, b.updatedAt),
	);
	for (const workspace of recent) {
		const match = targets.find(
			(target) =>
				target.machineId === workspace.placeId &&
				target.projectId === workspace.projectId,
		);
		if (match) return match;
	}
	return targets[0] ?? null;
}
