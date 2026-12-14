import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { toast } from "@superset/ui/sonner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { SettingsRow } from "../../../../../components/SettingsRow";

const NEVER = "never";
const RETENTION_DAYS = [15, 30, 60, 90] as const;

const retentionQueryKey = (hostUrl: string | null) =>
	["host-archived-workspace-cleanup", hostUrl] as const;

interface ArchivedWorkspaceCleanupRowProps {
	hostUrl: string | null;
	isHostOnline: boolean;
	hostName: string;
}

export function ArchivedWorkspaceCleanupRow({
	hostUrl,
	isHostOnline,
	hostName,
}: ArchivedWorkspaceCleanupRowProps) {
	const { t } = useLingui();
	const queryClient = useQueryClient();
	const query = useQuery({
		queryKey: retentionQueryKey(hostUrl),
		enabled: !!hostUrl && isHostOnline,
		retry: (count, error) => !isMissingProcedureError(error) && count < 2,
		queryFn: () => {
			if (!hostUrl) throw new Error("Host service unavailable");
			return getHostServiceClientByUrl(
				hostUrl,
			).settings.archivedWorkspaceCleanup.get.query();
		},
	});
	const mutation = useMutation({
		mutationFn: ({
			targetHostUrl,
			retentionDays,
		}: {
			targetHostUrl: string;
			retentionDays: number | null;
		}) =>
			getHostServiceClientByUrl(
				targetHostUrl,
			).settings.archivedWorkspaceCleanup.set.mutate({ retentionDays }),
		onSuccess: (_data, { targetHostUrl, retentionDays }) => {
			queryClient.setQueryData(retentionQueryKey(targetHostUrl), {
				retentionDays,
			});
		},
		onError: (error) => toast.error(errorMessage(error)),
	});

	const hostTooOld = isMissingProcedureError(query.error);
	const retentionDays = query.data?.retentionDays ?? null;
	const dayOptions =
		retentionDays === null || RETENTION_DAYS.some((d) => d === retentionDays)
			? RETENTION_DAYS
			: [...RETENTION_DAYS, retentionDays].sort((a, b) => a - b);

	return (
		<SettingsRow
			label={t({ message: "Delete archived workspaces" })}
			hint={
				hostTooOld
					? t({ message: `Update ${hostName} to use this setting.` })
					: t({
							message: `Archived workspaces on ${hostName} are deleted after this time, including gitignored files such as .env. Workspaces with uncommitted changes or unpushed commits are kept, and branches are never deleted.`,
						})
			}
		>
			<Select
				value={retentionDays === null ? NEVER : String(retentionDays)}
				disabled={
					!hostUrl || !isHostOnline || !query.data || mutation.isPending
				}
				onValueChange={(value) => {
					if (!hostUrl) return;
					mutation.mutate({
						targetHostUrl: hostUrl,
						retentionDays: value === NEVER ? null : Number(value),
					});
				}}
			>
				<SelectTrigger className="w-[180px]">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value={NEVER}>{t({ message: "Never" })}</SelectItem>
					{dayOptions.map((days) => (
						<SelectItem key={days} value={String(days)}>
							{t({
								message: plural(days, {
									one: "After # day",
									other: "After # days",
								}),
							})}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</SettingsRow>
	);
}
