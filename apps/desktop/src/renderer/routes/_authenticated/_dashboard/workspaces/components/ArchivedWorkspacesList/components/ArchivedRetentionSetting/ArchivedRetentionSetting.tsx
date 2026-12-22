import { Plural, Trans, useLingui } from "@lingui/react/macro";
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
import { toast } from "@superset/ui/sonner";
import { useState } from "react";
import {
	type ArchivedWorkspaceRetentionHours,
	useArchivedWorkspaceRetention,
} from "renderer/hooks/host-service/useArchivedWorkspaceRetention";
import { useHostUrl } from "renderer/hooks/host-service/useHostTargetUrl";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { reportRendererError } from "renderer/lib/report-renderer-error";
import { ArchivedWorkspaceRetentionSelect } from "renderer/routes/_authenticated/components/ArchivedWorkspaceRetentionSelect";
import { countExpiredArchives } from "../../utils/countExpiredArchives";

export function ArchivedRetentionSetting() {
	const localHostUrl = useHostUrl(null);
	const retention = useArchivedWorkspaceRetention(localHostUrl);
	const { t } = useLingui();
	const [pending, setPending] = useState<{
		hours: ArchivedWorkspaceRetentionHours;
		expiredCount: number;
	} | null>(null);
	const [isCounting, setIsCounting] = useState(false);

	if (!retention.supported) return null;

	// Counted from a fresh host answer: cached rows can be missing or stale,
	// and a wrong zero would skip the confirmation.
	const requestChange = async (hours: ArchivedWorkspaceRetentionHours) => {
		if (!localHostUrl) return;
		setIsCounting(true);
		try {
			const workspaces = await getHostServiceClientByUrl(
				localHostUrl,
			).workspace.list.query({ includeUserArchived: true });
			const expiredCount = countExpiredArchives(workspaces, {
				hours,
				now: Date.now(),
			});
			if (expiredCount === 0) retention.setHours(hours);
			else setPending({ hours, expiredCount });
		} catch (error) {
			reportRendererError(error);
			toast.error(
				t({
					message:
						"Couldn't check this device's archived workspaces. The setting was not changed.",
				}),
			);
		} finally {
			setIsCounting(false);
		}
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
				disabled={
					!localHostUrl ||
					retention.isLoading ||
					retention.isSaving ||
					isCounting
				}
				triggerClassName="h-7! w-auto gap-1.5 px-2 text-xs"
				onChange={(hours) => void requestChange(hours)}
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
