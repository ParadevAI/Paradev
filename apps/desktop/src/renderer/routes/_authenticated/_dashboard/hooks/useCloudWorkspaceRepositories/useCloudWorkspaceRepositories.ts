import type { RouterInputs } from "@superset/trpc";
import { useMutationState } from "@tanstack/react-query";
import { getMutationKey } from "@trpc/react-query";
import { useMemo } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

export function useCloudWorkspaceRepositories({
	organizationId,
	enabled = true,
}: {
	organizationId: string | null;
	enabled?: boolean;
}) {
	const { data, refetch, isError } =
		cloudTrpc.cloudWorkspace.repositories.useQuery(
			{ organizationId: organizationId ?? "" },
			{ enabled: enabled && organizationId !== null, staleTime: 5 * 60_000 },
		);
	const utils = cloudTrpc.useUtils();
	// Until the server lists its repositories, a create files under its
	// environment's primary repository.
	const creating = useMutationState({
		filters: {
			mutationKey: getMutationKey(cloudTrpc.cloudWorkspace.create),
			predicate: ({ state }) =>
				state.status === "pending" || state.status === "success",
		},
		select: ({ state }) => {
			const { id, organizationId, environmentId } =
				state.variables as RouterInputs["cloudWorkspace"]["create"];
			const environment = utils.environment.list
				.getData({ organizationId })
				?.find((candidate) => candidate.id === environmentId);
			const primary = environment?.repositories.find(
				(repository) => repository.id === environment.primaryRepositoryId,
			);
			return { id, fullName: primary?.fullName };
		},
	});
	return useMemo(() => {
		const repositoriesById = new Map<string, string[]>();
		const primaryRepositoryById = new Map<string, string>();
		for (const row of data ?? []) {
			const names = repositoriesById.get(row.cloudWorkspaceId) ?? [];
			if (row.primary) {
				names.unshift(row.fullName);
				primaryRepositoryById.set(row.cloudWorkspaceId, row.fullName);
			} else {
				names.push(row.fullName);
			}
			repositoriesById.set(row.cloudWorkspaceId, names);
		}
		for (const { id, fullName } of creating) {
			if (!id || !fullName || repositoriesById.has(id)) continue;
			repositoriesById.set(id, [fullName]);
			primaryRepositoryById.set(id, fullName);
		}
		return {
			repositoriesById,
			primaryRepositoryById,
			// An errored lookup still counts: rows file under the "Cloud" stand-in
			// rather than never being placed.
			isReady: data !== undefined || isError,
			refetch,
		};
	}, [data, creating, refetch, isError]);
}
