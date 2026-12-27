import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { toast } from "@superset/ui/sonner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";

export type ArchivedWorkspaceRetentionHours = 0 | 1 | 24 | 72 | 168;

/** A host older than 1 hour and 1 day returns only `days` and accepts 0, 3 or 7. */
export function readRetention(
	data: { days: number; hours?: number } | undefined,
): { hours: number | null; supportsHours: boolean } {
	if (!data) return { hours: null, supportsHours: false };
	if (typeof data.hours === "number") {
		return { hours: data.hours, supportsHours: true };
	}
	return { hours: data.days * 24, supportsHours: false };
}

export function retentionSetInput(
	hours: ArchivedWorkspaceRetentionHours,
	supportsHours: boolean,
): { hours: ArchivedWorkspaceRetentionHours } | { days: 0 | 3 | 7 } {
	return supportsHours ? { hours } : { days: (hours / 24) as 0 | 3 | 7 };
}

const retentionQueryKey = (hostUrl: string | null) =>
	["host-archived-workspace-retention", hostUrl] as const;

/** A host older than this setting has no procedure for it: `supported` is false. */
export function useArchivedWorkspaceRetention(
	hostUrl: string | null,
	{
		enabled = true,
		watchCleanup = false,
	}: { enabled?: boolean; watchCleanup?: boolean } = {},
) {
	const { t } = useLingui();
	const queryClient = useQueryClient();
	const query = useQuery({
		queryKey: retentionQueryKey(hostUrl),
		enabled: !!hostUrl && enabled,
		refetchInterval: watchCleanup ? 60_000 : false,
		retry: (failureCount, error) =>
			!isMissingProcedureError(error) && failureCount < 3,
		queryFn: () => {
			if (!hostUrl) throw new Error("Host service unavailable");
			return getHostServiceClientByUrl(
				hostUrl,
			).settings.archivedWorkspaceRetention.get.query();
		},
	});
	const mutation = useMutation({
		mutationFn: ({
			hostUrl: target,
			input,
		}: {
			hostUrl: string | null;
			input: ReturnType<typeof retentionSetInput>;
		}) => {
			if (!target) throw new Error("Host service unavailable");
			return getHostServiceClientByUrl(
				target,
			).settings.archivedWorkspaceRetention.set.mutate(input);
		},
		onSuccess: async (data, { hostUrl: target }) => {
			// A read sent before the save must not land after it.
			await queryClient.cancelQueries({ queryKey: retentionQueryKey(target) });
			queryClient.setQueryData(retentionQueryKey(target), data);
		},
		onError: (err) =>
			toast.error(
				errorMessage(
					err,
					t({
						message: "Failed to update when archived workspaces are deleted",
					}),
				),
			),
	});

	const { hours, supportsHours } = readRetention(query.data);
	return {
		hours,
		supportsHours,
		overrides: query.data?.overrides,
		skipped: query.data?.skipped,
		supported: !isMissingProcedureError(query.error),
		isLoading: query.isLoading,
		setHours: (next: ArchivedWorkspaceRetentionHours) =>
			mutation.mutate({
				hostUrl,
				input: retentionSetInput(next, supportsHours),
			}),
		isSaving: mutation.isPending,
	};
}

export type ArchiveCleanupReason = NonNullable<
	ReturnType<typeof useArchivedWorkspaceRetention>["skipped"]
>[number]["reason"];
