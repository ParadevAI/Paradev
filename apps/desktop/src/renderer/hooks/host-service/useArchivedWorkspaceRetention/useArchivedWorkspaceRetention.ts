import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { toast } from "@superset/ui/sonner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authClient } from "renderer/lib/auth-client";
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

export function personalRetention<T extends { userId?: string }>(
	data: T | undefined,
	userId: string | undefined,
) {
	return userId && data?.userId === userId ? data : undefined;
}

const retentionQueryKey = (
	hostUrl: string | null,
	userId: string | undefined,
) => ["host-archived-workspace-retention", hostUrl, userId] as const;

/** A host older than this setting has no procedure for it: `supported` is false. */
export function useArchivedWorkspaceRetention(
	hostUrl: string | null,
	{
		enabled = true,
		watchCleanup = false,
	}: { enabled?: boolean; watchCleanup?: boolean } = {},
) {
	const { t } = useLingui();
	const { data: session } = authClient.useSession();
	const userId = session?.user.id;
	const queryClient = useQueryClient();
	const query = useQuery({
		queryKey: retentionQueryKey(hostUrl, userId),
		enabled: !!hostUrl && !!userId && enabled,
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
			input: { hours: ArchivedWorkspaceRetentionHours; expectedUserId: string };
		}) => {
			if (!target) throw new Error("Host service unavailable");
			return getHostServiceClientByUrl(
				target,
			).settings.archivedWorkspaceRetention.setPersonal.mutate(input);
		},
		onSuccess: async (data, { hostUrl: target }) => {
			// A read sent before the save must not land after it.
			await queryClient.cancelQueries({
				queryKey: retentionQueryKey(target, data.userId),
			});
			queryClient.setQueryData(retentionQueryKey(target, data.userId), data);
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

	const personal = personalRetention(query.data, userId);
	const { hours, supportsHours } = readRetention(personal);
	return {
		userId: personal?.userId,
		hours,
		supportsHours,
		overrides: personal?.overrides,
		skipped: personal?.skipped,
		supported: !!personal || (query.isLoading && !query.data),
		isLoading: query.isLoading,
		listArchives: async () => {
			if (!hostUrl || !personal) throw new Error("Host service unavailable");
			return getHostServiceClientByUrl(hostUrl).workspace.list.query({
				includeUserArchived: true,
			});
		},
		setHours: (next: ArchivedWorkspaceRetentionHours) =>
			personal &&
			mutation.mutate({
				hostUrl,
				input: { hours: next, expectedUserId: personal.userId },
			}),
		isSaving: mutation.isPending,
	};
}

export type ArchiveCleanupReason = NonNullable<
	ReturnType<typeof useArchivedWorkspaceRetention>["skipped"]
>[number]["reason"];
