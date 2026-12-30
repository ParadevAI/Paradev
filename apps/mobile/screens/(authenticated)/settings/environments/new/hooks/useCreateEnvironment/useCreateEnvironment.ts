import { useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
	type CloudEnvironmentRow,
	getCloudEnvironmentsQueryKey,
} from "@/hooks/useCloudEnvironments";
import { apiClient } from "@/lib/trpc/client";
import { useCloudFailureAlert } from "@/screens/(authenticated)/hooks/useCloudFailureAlert";
import { getEnvironmentUsageQueryKey } from "../useEnvironmentUsage";
import type { GithubRepository } from "../useGithubApp";

/** Saves a personal environment, named after its primary (first) repository. */
export function useCreateEnvironment(organizationId: string) {
	const { t } = useLingui();
	const queryClient = useQueryClient();
	const alertFailure = useCloudFailureAlert();
	const listKey = getCloudEnvironmentsQueryKey(organizationId);

	return useMutation({
		mutationFn: async (
			repositories: readonly [GithubRepository, ...GithubRepository[]],
		): Promise<CloudEnvironmentRow> => {
			const [primary] = repositories;
			const environment = await apiClient.environment.create.mutate({
				organizationId,
				name: primary.name,
				repositoryIds: repositories.map((repository) => repository.id),
				primaryRepositoryId: primary.id,
				scope: "personal",
			});
			return {
				...environment,
				repositories: repositories.map(
					({ id, fullName, owner, name, defaultBranch }) => ({
						id,
						fullName,
						owner,
						name,
						defaultBranch,
					}),
				),
				projectIds: [],
			};
		},
		onSuccess: (environment) => {
			// The new session picks it by id, so the list must hold it now.
			queryClient.setQueryData<CloudEnvironmentRow[]>(
				listKey,
				(rows) => rows && [...rows, environment],
			);
		},
		onError: (error) =>
			alertFailure(t({ message: "Could not create environment" }), error),
		// Also after a failure: a create whose answer was lost may have saved one.
		onSettled: () => {
			void queryClient.invalidateQueries({ queryKey: listKey });
			void queryClient.invalidateQueries({
				queryKey: getEnvironmentUsageQueryKey(organizationId),
			});
		},
	});
}
