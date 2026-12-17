import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { toast } from "@superset/ui/sonner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";

export type ArchivedWorkspaceRetentionDays = 0 | 3 | 7;

/** A host older than this setting has no procedure for it: `supported` is false. */
export function useArchivedWorkspaceRetention(
	hostUrl: string | null,
	{ enabled = true }: { enabled?: boolean } = {},
) {
	const { t } = useLingui();
	const queryClient = useQueryClient();
	const queryKey = ["host-archived-workspace-retention", hostUrl] as const;
	const query = useQuery({
		queryKey,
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
		mutationFn: (days: ArchivedWorkspaceRetentionDays) => {
			if (!hostUrl) throw new Error("Host service unavailable");
			return getHostServiceClientByUrl(
				hostUrl,
			).settings.archivedWorkspaceRetention.set.mutate({ days });
		},
		onSuccess: (data) => queryClient.setQueryData(queryKey, data),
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

	return {
		days: query.data?.days ?? null,
		supported: !isMissingProcedureError(query.error),
		isLoading: query.isLoading,
		setDays: mutation.mutate,
		isSaving: mutation.isPending,
	};
}
