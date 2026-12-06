import { FEATURE_FLAGS } from "@superset/shared/constants";
import type { RouterInputs, RouterOutputs } from "@superset/trpc";
import { useMutationState } from "@tanstack/react-query";
import { getMutationKey } from "@trpc/react-query";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { useMemo } from "react";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { useArchivingCloudWorkspaceIds } from "renderer/hooks/useArchivingCloudWorkspaceIds";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { creatingCloudWorkspaceRow } from "./utils/creatingCloudWorkspaceRow";

export type CloudWorkspaceRow = RouterOutputs["cloudWorkspace"]["list"][number];

/**
 * Someone is watching a provisioning row, so poll like it: a warm sandbox is
 * up in about a second, and this poll is now the longest part of the wait
 * between pressing create and the workspace opening.
 */
const PROVISIONING_POLL_MS = 1_000;

interface CloudWorkspacesValue {
	/** Undefined until the list has been fetched; empty when it never will be. */
	workspaces: CloudWorkspaceRow[] | undefined;
	organizationId: string | null;
	/** False until the server has answered; a copy restored from disk is stale. */
	isFresh: boolean;
	/** True only while the first fetch is in flight with nothing to show; false once it answered, failed, or never runs. */
	isLoading: boolean;
}

/**
 * Every cloud workspace in the active organization, including the ones still
 * provisioning and the ones that failed. The row exists from the moment create
 * returns, and both the sidebar and the workspace route render it long before
 * a sandbox is behind it.
 *
 * Shared rather than queried per consumer so the refetch cadence is one
 * decision: while anything is provisioning there is a screen waiting on the
 * flip to `ready`, which the fast poll catches within a second; every other
 * change arrives as a realtime nudge.
 */
export function useCloudWorkspaces(): CloudWorkspacesValue {
	const flagEnabled = useFeatureFlagEnabled(FEATURE_FLAGS.CLOUD_WORKSPACES);
	const organizationId = useActiveOrganizationId();
	const enabled = Boolean(flagEnabled && organizationId);

	const query = cloudTrpc.cloudWorkspace.list.useQuery(
		{ organizationId: organizationId ?? "" },
		{
			enabled,
			// The realtime channel nudges on every status write; the fast poll
			// only bridges a provisioning row so `ready` lands within a second.
			refetchInterval: (current) =>
				current.state.data?.some((row) => row.status === "provisioning")
					? PROVISIONING_POLL_MS
					: false,
			refetchIntervalInBackground: true,
		},
	);

	// A poll or nudge that lands before the archive commits still lists the row.
	const archiving = useArchivingCloudWorkspaceIds();
	const creating = useMutationState({
		filters: {
			mutationKey: getMutationKey(cloudTrpc.cloudWorkspace.create),
			status: "pending",
		},
		// Plain values only: a new object here re-renders on every mutation event.
		select: (mutation) => ({
			input: mutation.state
				.variables as RouterInputs["cloudWorkspace"]["create"] & {
				id: string;
			},
			submittedAt: mutation.state.submittedAt,
		}),
	});
	const workspaces = useMemo(() => {
		const listed =
			archiving.length === 0
				? query.data
				: query.data?.filter((row) => !archiving.includes(row.id));
		const unlisted = creating
			.filter(
				({ input }) =>
					input.organizationId === organizationId &&
					!listed?.some(({ id }) => id === input.id),
			)
			.map(({ input, submittedAt }) =>
				creatingCloudWorkspaceRow(input, new Date(submittedAt)),
			);
		return unlisted.length === 0 ? listed : [...unlisted, ...(listed ?? [])];
	}, [query.data, archiving, creating, organizationId]);

	return {
		// A disabled query still holds the copy restored from disk.
		workspaces: enabled ? workspaces : [],
		organizationId,
		isFresh: query.isSuccess && !query.isStale,
		isLoading: query.isLoading,
	};
}
