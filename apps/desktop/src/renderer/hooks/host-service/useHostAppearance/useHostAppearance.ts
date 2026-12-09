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
		mutationFn: (appearance: HostAppearance) =>
			getHostServiceClientByUrl(
				hostUrl as string,
			).settings.hostAppearance.set.mutate(appearance),
		onSuccess: (appearance) =>
			queryClient.setQueryData(["host-appearance", hostUrl], appearance),
		onError: (error) => toast.error(errorMessage(error)),
	});
}
