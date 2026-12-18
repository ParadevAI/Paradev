import { Plural, Trans } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";

interface ArchivedRetentionTextProps {
	workspaces: Pick<AccessibleV2Workspace, "hostType" | "archiveReason">[];
	/** This device's setting; null while unknown or on a host without it. */
	retentionHours: number | null;
	className?: string;
}

export function ArchivedRetentionText({
	workspaces,
	retentionHours,
	className,
}: ArchivedRetentionTextProps) {
	const localArchives = workspaces.filter(
		(workspace) =>
			workspace.hostType !== "cloud" && workspace.archiveReason === "user",
	);
	if (localArchives.length === 0) return null;
	const hasCloudArchive = workspaces.some(
		(workspace) => workspace.hostType === "cloud",
	);
	const hours = localArchives.every(
		(workspace) => workspace.hostType === "local-device",
	)
		? retentionHours
		: null;

	const days = (hours ?? 0) / 24;

	return (
		<span className={cn("text-[11px] text-muted-foreground", className)}>
			{hours === null ? (
				<Trans>
					Workspaces on your devices are deleted some time after archiving
				</Trans>
			) : hours === 0 ? (
				hasCloudArchive ? (
					<Trans>
						Workspaces on your devices are deleted a minute after archiving
					</Trans>
				) : (
					<Trans>Deleted a minute after archiving</Trans>
				)
			) : hours % 24 !== 0 ? (
				hasCloudArchive ? (
					<Plural
						value={hours}
						one="Workspaces on your devices are deleted # hour after archiving"
						other="Workspaces on your devices are deleted # hours after archiving"
					/>
				) : (
					<Plural
						value={hours}
						one="Deleted # hour after archiving"
						other="Deleted # hours after archiving"
					/>
				)
			) : hasCloudArchive ? (
				<Plural
					value={days}
					one="Workspaces on your devices are deleted # day after archiving"
					other="Workspaces on your devices are deleted # days after archiving"
				/>
			) : (
				<Plural
					value={days}
					one="Deleted # day after archiving"
					other="Deleted # days after archiving"
				/>
			)}
		</span>
	);
}
