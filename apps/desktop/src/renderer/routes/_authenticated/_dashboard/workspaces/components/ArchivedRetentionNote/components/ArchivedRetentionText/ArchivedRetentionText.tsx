import { Plural, Trans } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";

interface ArchivedRetentionTextProps {
	workspaces: AccessibleV2Workspace[];
	/** This device's setting; null while unknown or on a host without it. */
	retentionDays: number | null;
	className?: string;
}

export function ArchivedRetentionText({
	workspaces,
	retentionDays,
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
	const days = localArchives.every(
		(workspace) => workspace.hostType === "local-device",
	)
		? retentionDays
		: null;

	return (
		<span className={cn("text-[11px] text-muted-foreground", className)}>
			{days === null ? (
				<Trans>
					Workspaces on your devices are deleted some time after archiving
				</Trans>
			) : days === 0 ? (
				hasCloudArchive ? (
					<Trans>
						Workspaces on your devices are deleted a minute after archiving
					</Trans>
				) : (
					<Trans>Deleted a minute after archiving</Trans>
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
