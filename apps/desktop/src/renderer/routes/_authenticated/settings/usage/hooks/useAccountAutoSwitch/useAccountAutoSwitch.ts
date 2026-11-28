import type { AppRouter } from "@superset/host-service";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { HOST_USAGE_QUOTA_QUERY_KEY } from "renderer/hooks/host-service/useHostUsageQuota";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";

export type AccountAutoSwitchState =
	inferRouterOutputs<AppRouter>["usage"]["autoSwitch"];
type AutoSwitchSettings = AccountAutoSwitchState["settings"];

// The host checks every 2 minutes; polling a little faster surfaces a switch
// it made on its own without a page refresh. Local read, no provider calls.
const AUTO_SWITCH_POLL_INTERVAL_MS = 60_000;

/**
 * Per-provider "switch the default account when it runs out of quota"
 * settings on a host, plus the last switch the host made.
 */
export function useAccountAutoSwitch(hostUrl: string | null) {
	const queryClient = useQueryClient();
	const queryKey = ["host-usage-auto-switch", hostUrl] as const;

	const query = useQuery({
		queryKey,
		enabled: !!hostUrl,
		queryFn: () => {
			if (!hostUrl) return null;
			return getHostServiceClientByUrl(hostUrl).usage.autoSwitch.query();
		},
		refetchInterval: AUTO_SWITCH_POLL_INTERVAL_MS,
	});

	const mutation = useMutation({
		mutationFn: async (settings: AutoSwitchSettings) => {
			if (!hostUrl) throw new Error("No host connection.");
			return getHostServiceClientByUrl(hostUrl).usage.setAutoSwitch.mutate(
				settings,
			);
		},
		onMutate: async (settings) => {
			await queryClient.cancelQueries({ queryKey });
			const previous = queryClient.getQueryData<AccountAutoSwitchState | null>(
				queryKey,
			);
			if (previous) {
				queryClient.setQueryData(queryKey, { ...previous, settings });
			}
			return { previous };
		},
		onError: (_error, _settings, context) => {
			if (context?.previous) {
				queryClient.setQueryData(queryKey, context.previous);
			}
		},
		onSettled: () => {
			// Turning it on can switch the default right away.
			void queryClient.invalidateQueries({ queryKey });
			void queryClient.invalidateQueries({
				queryKey: [...HOST_USAGE_QUOTA_QUERY_KEY, hostUrl],
			});
		},
	});

	return { query, mutation };
}
