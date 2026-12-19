import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { toast } from "@superset/ui/sonner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";

export type ArchivedWorkspaceRetentionDays = 0 | 1 | 3 | 7;

const retentionQueryKey = (hostUrl: string | null) =>
	["host-archived-workspace-retention", hostUrl] as const;

/** A host older than an option refuses it. */
function isRejectedValue(error: unknown): boolean {
	return error instanceof TRPCClientError && error.data?.code === "BAD_REQUEST";
}

/** A host older than this setting has no procedure for it: `supported` is false. */
export function useArchivedWorkspaceRetention(
	hostUrl: string | null,
	{ enabled = true }: { enabled?: boolean } = {},
) {
	const { t } = useLingui();
	const queryClient = useQueryClient();
	const query = useQuery({
		queryKey: retentionQueryKey(hostUrl),
		enabled: !!hostUrl && enabled,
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
			days,
		}: {
			hostUrl: string | null;
			days: ArchivedWorkspaceRetentionDays;
		}) => {
			if (!target) throw new Error("Host service unavailable");
			return getHostServiceClientByUrl(
				target,
			).settings.archivedWorkspaceRetention.set.mutate({ days });
		},
		onSuccess: async (data, { hostUrl: target }) => {
			// A read sent before the save must not land after it.
			await queryClient.cancelQueries({ queryKey: retentionQueryKey(target) });
			queryClient.setQueryData(retentionQueryKey(target), data);
		},
		onError: (err) =>
			toast.error(
				isRejectedValue(err)
					? t({ message: "This host needs an update" })
					: errorMessage(
							err,
							t({
								message:
									"Failed to update when archived workspaces are deleted",
							}),
						),
			),
	});

	return {
		days: query.data?.days ?? null,
		supported: !isMissingProcedureError(query.error),
		isLoading: query.isLoading,
		setDays: (days: ArchivedWorkspaceRetentionDays) =>
			mutation.mutate({ hostUrl, days }),
		isSaving: mutation.isPending,
	};
}
