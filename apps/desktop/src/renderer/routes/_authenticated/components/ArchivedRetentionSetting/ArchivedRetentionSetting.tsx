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
import type {
	ArchivedWorkspaceRetentionHours,
	useArchivedWorkspaceRetention,
} from "renderer/hooks/host-service/useArchivedWorkspaceRetention";
import { reportRendererError } from "renderer/lib/report-renderer-error";
import { ArchivedWorkspaceRetentionSelect } from "renderer/routes/_authenticated/components/ArchivedWorkspaceRetentionSelect";
import { countExpiredArchives } from "./utils/countExpiredArchives";

export function ArchivedRetentionSetting({
	retention,
	hostName,
	disabled,
	triggerClassName,
}: {
	retention: Pick<
		ReturnType<typeof useArchivedWorkspaceRetention>,
		| "userId"
		| "hours"
		| "overrides"
		| "supportsHours"
		| "isLoading"
		| "isSaving"
		| "setHours"
	> & {
		listArchives: () => Promise<Parameters<typeof countExpiredArchives>[0]>;
	};
	hostName?: string;
	disabled?: boolean;
	triggerClassName?: string;
}) {
	const { t } = useLingui();
	const [pending, setPending] = useState<{
		hours: ArchivedWorkspaceRetentionHours;
		expiredCount: number;
	} | null>(null);
	const [isCounting, setIsCounting] = useState(false);

	const device = hostName ?? t({ message: "this device" });
	const count = pending?.expiredCount ?? 0;

	// Counted from a fresh host answer: cached rows can be missing or stale,
	// and a wrong zero would skip the confirmation.
	const requestChange = async (hours: ArchivedWorkspaceRetentionHours) => {
		if (disabled || !retention.userId) return;
		setIsCounting(true);
		try {
			const workspaces = await retention.listArchives();
			const expiredCount = countExpiredArchives(workspaces, {
				hours,
				userId: retention.userId,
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
			<ArchivedWorkspaceRetentionSelect
				value={retention.hours}
				hasPreviousDefaults={!!retention.overrides?.length}
				supportsHours={retention.supportsHours}
				disabled={
					disabled ||
					!retention.userId ||
					retention.isLoading ||
					retention.isSaving ||
					isCounting
				}
				triggerClassName={triggerClassName}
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
							<Trans>Change archive retention?</Trans>
						</AlertDialogTitle>
						<AlertDialogDescription>
							<Plural
								value={count}
								one={`Only your archives on ${device} are affected. Cleanup may delete one folder within minutes. Branches are kept. Files ignored by Git will be lost.`}
								other={`Only your archives on ${device} are affected. Cleanup may delete up to # folders within minutes. Branches are kept. Files ignored by Git will be lost.`}
							/>
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>
							<Trans>Cancel</Trans>
						</AlertDialogCancel>
						<AlertDialogAction
							disabled={disabled || retention.isSaving}
							onClick={() => {
								if (pending) retention.setHours(pending.hours);
							}}
						>
							<Trans>Apply</Trans>
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
