import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";

export function orderWorkspaces(
	workspaces: readonly HostWorkspaceItem[],
	pinnedAt: Readonly<Record<string, number>>,
	activityTs: (workspace: HostWorkspaceItem) => number,
): HostWorkspaceItem[] {
	return workspaces
		.map((workspace) => {
			const time = activityTs(workspace);
			return {
				workspace,
				pin: pinnedAt[workspace.id],
				time: Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time,
			};
		})
		.sort((a, b) => {
			if (a.pin === undefined && b.pin === undefined) return b.time - a.time;
			if (a.pin === undefined) return 1;
			if (b.pin === undefined) return -1;
			return a.pin - b.pin;
		})
		.map(({ workspace }) => workspace);
}
