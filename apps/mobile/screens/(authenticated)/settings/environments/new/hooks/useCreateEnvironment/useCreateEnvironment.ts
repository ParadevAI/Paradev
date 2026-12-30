import { useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert } from "react-native";
import {
	type CloudEnvironmentRow,
	getCloudEnvironmentsQueryKey,
} from "@/hooks/useCloudEnvironments";
import { billingRefusal, errorCopy } from "@/lib/errors";
import { apiClient } from "@/lib/trpc/client";
import { useUpgrade } from "@/lib/upgrade";
import { getEnvironmentUsageQueryKey } from "../useEnvironmentLimit";
import type { GithubRepository } from "../useGithubRepositories";

/** Saves a personal environment, named after its primary (first) repository. */
export function useCreateEnvironment(organizationId: string) {
	const { t } = useLingui();
	const queryClient = useQueryClient();
	const { canManagePlan, openBillingSettings } = useUpgrade();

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
			const listKey = getCloudEnvironmentsQueryKey(organizationId);
			queryClient.setQueryData<CloudEnvironmentRow[]>(
				listKey,
				(rows) => rows && [...rows, environment],
			);
			void queryClient.invalidateQueries({ queryKey: listKey });
		},
		onError: (error) => {
			const refusal = billingRefusal(error);
			Alert.alert(
				refusal?.title ?? t({ message: "Could not create environment" }),
				errorCopy(error),
				refusal && canManagePlan
					? [
							{ style: "cancel", text: t({ message: "Dismiss" }) },
							{
								text: t({ message: "Manage plan" }),
								onPress: openBillingSettings,
							},
						]
					: undefined,
			);
		},
		onSettled: () =>
			void queryClient.invalidateQueries({
				queryKey: getEnvironmentUsageQueryKey(organizationId),
			}),
	});
}
