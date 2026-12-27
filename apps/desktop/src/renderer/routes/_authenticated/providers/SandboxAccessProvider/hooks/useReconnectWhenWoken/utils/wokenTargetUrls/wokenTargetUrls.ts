import { isAwakeCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";

export function wokenTargetUrls(
	previousStatuses: ReadonlyMap<string, string>,
	rows: readonly { id: string; status: string }[],
	targets: readonly { workspaceId: string; url: string }[],
): string[] {
	const woken = new Set(
		rows
			.filter((row) => {
				const previous = previousStatuses.get(row.id);
				return (
					previous !== undefined &&
					!isAwakeCloudWorkspaceStatus(previous) &&
					isAwakeCloudWorkspaceStatus(row.status)
				);
			})
			.map((row) => row.id),
	);
	return targets
		.filter((target) => woken.has(target.workspaceId))
		.map((target) => target.url);
}
