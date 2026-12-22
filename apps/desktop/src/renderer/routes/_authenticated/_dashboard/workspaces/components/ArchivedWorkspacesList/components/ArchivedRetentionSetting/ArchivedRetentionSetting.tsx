import { Plural, Trans } from "@lingui/react/macro";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@superset/ui/alert-dialog";
import { useState } from "react";
import {
	type ArchivedWorkspaceRetentionHours,
	useArchivedWorkspaceRetention,
} from "renderer/hooks/host-service/useArchivedWorkspaceRetention";
import { useHostUrl } from "renderer/hooks/host-service/useHostTargetUrl";
import { ArchivedWorkspaceRetentionSelect } from "renderer/routes/_authenticated/components/ArchivedWorkspaceRetentionSelect";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { countExpiredArchives } from "../../utils/countExpiredArchives";

export function ArchivedRetentionSetting() {
	const localHostUrl = useHostUrl(null);
	const retention = useArchivedWorkspaceRetention(localHostUrl);
	const { machineId } = useLocalHostService();
	const { archivedWorkspaces } = useHostWorkspaces();
	const [pending, setPending] = useState<{
		hours: ArchivedWorkspaceRetentionHours;
		expiredCount: number;
	} | null>(null);

	if (!retention.supported) return null;

	const requestChange = (hours: ArchivedWorkspaceRetentionHours) => {
		const expiredCount = countExpiredArchives(archivedWorkspaces, {
			machineId,
			hours,
			now: Date.now(),
		});
		if (expiredCount === 0) {
			retention.setHours(hours);
			return;
		}
		setPending({ hours, expiredCount });
	};

	return (
		<>
			<span className="text-[11px] text-muted-foreground">
				<Trans>Delete archived workspaces on this device</Trans>
			</span>
			<ArchivedWorkspaceRetentionSelect
				value={retention.hours}
				hasPreviousDefaults={!!retention.overrides?.length}
				supportsHours={retention.supportsHours}
				disabled={!localHostUrl || retention.isLoading || retention.isSaving}
				triggerClassName="h-7! w-auto gap-1.5 px-2 text-xs"
				onChange={requestChange}
			/>
			<AlertDialog
				open={pending !== null}
				onOpenChange={(open) => {
					if (!open) setPending(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							<Plural
								value={pending?.expiredCount ?? 0}
								one="Delete # archived workspace now?"
								other="Delete # archived workspaces now?"
							/>
						</AlertDialogTitle>
						<AlertDialogDescription>
							<Trans>
								They are older than the new limit, so this device deletes their
								folders in the next few minutes. Branches are kept and
								uncommitted changes are saved. Files that git ignores are lost.
							</Trans>
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>
							<Trans>Cancel</Trans>
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={() => {
								if (pending) retention.setHours(pending.hours);
							}}
						>
							<Trans>Delete</Trans>
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
