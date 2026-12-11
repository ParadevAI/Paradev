import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { HostIconName } from "renderer/components/HostIcon";
import { useHostUrl } from "renderer/hooks/host-service/useHostTargetUrl";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";

export type HostAppearance = { icon: HostIconName; color: string };

export function useHostAppearance(
	hostId: string | undefined,
	isOnline: boolean,
) {
	const hostUrl = useHostUrl(hostId);
	return useQuery({
		queryKey: ["host-appearance", hostUrl],
		queryFn: () =>
			getHostServiceClientByUrl(
				hostUrl as string,
			).settings.hostAppearance.get.query(),
		enabled: Boolean(hostUrl) && isOnline,
		meta: { persist: true },
		refetchInterval: 15_000,
		refetchOnWindowFocus: true,
		retry: false,
	});
}

export function useSetHostAppearance(hostId: string) {
	const hostUrl = useHostUrl(hostId);
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (appearance: HostAppearance) => {
			if (!hostUrl) throw new Error("Host unavailable");
			const saved =
				await getHostServiceClientByUrl(
					hostUrl,
				).settings.hostAppearance.set.mutate(appearance);
			return { hostUrl, appearance: saved };
		},
		onSuccess: async ({ hostUrl: targetUrl, appearance }) => {
			const queryKey = ["host-appearance", targetUrl];
			await queryClient.cancelQueries({ queryKey, exact: true });
			queryClient.setQueryData(queryKey, appearance);
		},
		onError: (error) => toast.error(errorMessage(error)),
	});
}
