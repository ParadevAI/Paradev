import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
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
	const { formatNumber } = useFormat();
	const [pending, setPending] = useState<{
		hours: ArchivedWorkspaceRetentionHours;
		expiredCount: number;
	} | null>(null);
	const [isCounting, setIsCounting] = useState(false);

	const device = hostName ?? t({ message: "this device" });
	const count = pending?.expiredCount ?? 0;
	const hours = pending?.hours ?? 0;
	const duration = formatNumber(hours >= 24 ? hours / 24 : 1, {
		style: "unit",
		unit: hours === 0 ? "minute" : hours === 1 ? "hour" : "day",
		unitDisplay: "long",
	});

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
				selectedHostName={device}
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
							<Trans>Change automatic deletion to {duration}?</Trans>
						</AlertDialogTitle>
						<AlertDialogDescription>
							<Plural
								value={count}
								one={`One of your archives on ${device} has already reached this limit. Its folder may be deleted within minutes.`}
								other={`# of your archives on ${device} have already reached this limit. Their folders may be deleted within minutes.`}
							/>
							<span className="mt-2 block">
								<Trans>
									Git branches are kept. Files ignored by Git will be lost.
								</Trans>
							</span>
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
							<Trans>Save setting</Trans>
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
