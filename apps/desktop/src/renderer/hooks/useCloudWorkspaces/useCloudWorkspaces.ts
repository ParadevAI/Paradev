import type { RouterOutputs } from "@superset/trpc";
import { useMutationState, useQueryClient } from "@tanstack/react-query";
import { getMutationKey } from "@trpc/react-query";
import { useEffect, useMemo } from "react";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { useArchivingCloudWorkspaceIds } from "renderer/hooks/useArchivingCloudWorkspaceIds";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import {
	type CreatingCloudWorkspace,
	withCreatingCloudWorkspaces,
} from "./utils/withCreatingCloudWorkspaces";

export type CloudWorkspaceRow = Omit<
	RouterOutputs["cloudWorkspace"]["list"][number],
	| "provider"
	| "providerSandboxId"
	| "bootAgentCredentialDigest"
	| "usageStopAt"
	| "sandboxExpiresAt"
	| "sandboxSessionId"
	| "workspaceDrive"
	| "version"
>;

const CREATE_KEY = getMutationKey(cloudTrpc.cloudWorkspace.create);

/**
 * Someone is watching a provisioning row, so poll like it: a warm sandbox is
 * up in about a second, and this poll is now the longest part of the wait
 * between pressing create and the workspace opening.
 */
const PROVISIONING_POLL_MS = 1_000;

const NO_CLOUD_WORKSPACES: CloudWorkspaceRow[] = [];

interface CloudWorkspacesValue {
	/** Undefined until the list has been fetched; empty when it never will be, or when the fetch failed with nothing to show. */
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
	const organizationId = useActiveOrganizationId();
	const enabled = Boolean(organizationId);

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
	// A list read before the insert can land after the create answers, so an
	// answered create stays until a list has its row.
	const creating = useMutationState({
		filters: {
			mutationKey: CREATE_KEY,
			predicate: ({ state }) =>
				state.status === "pending" || state.status === "success",
		},
		select: (mutation): CreatingCloudWorkspace => ({
			input: mutation.state.variables as CreatingCloudWorkspace["input"],
			submittedAt: mutation.state.submittedAt,
		}),
	});
	const queryClient = useQueryClient();
	useEffect(() => {
		const mutations = queryClient.getMutationCache();
		const pruneListed = () => {
			for (const mutation of mutations.findAll({
				mutationKey: CREATE_KEY,
				status: "success",
			})) {
				const { id } = mutation.state.variables as { id: string };
				if (query.data?.some((row) => row.id === id))
					mutations.remove(mutation);
			}
		};
		pruneListed();
		return mutations.subscribe(pruneListed);
	}, [queryClient, query.data]);
	const listed =
		query.isError && query.data === undefined
			? NO_CLOUD_WORKSPACES
			: query.data;
	const workspaces = useMemo(
		() =>
			withCreatingCloudWorkspaces(
				archiving.length === 0
					? listed
					: listed?.filter((row) => !archiving.includes(row.id)),
				creating,
				organizationId,
			),
		[listed, archiving, creating, organizationId],
	);

	return {
		// A disabled query still holds the copy restored from disk.
		workspaces: enabled ? workspaces : [],
		organizationId,
		isFresh: query.isSuccess && !query.isStale,
		isLoading: query.isLoading,
	};
}
