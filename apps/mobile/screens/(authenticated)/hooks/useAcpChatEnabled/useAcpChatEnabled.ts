import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useSession } from "@/lib/auth/client";
import { apiClient } from "@/lib/trpc/client";
import { userSettingsKey } from "./userSettingsKey";

export function userSettingsQuery(userId: string | undefined) {
	return {
		queryKey: userSettingsKey(userId),
		queryFn: () => apiClient.userSettings.get.query(),
		enabled: !!userId,
		staleTime: 60_000,
	};
}

export function useAcpChatEnabled(): boolean {
	const { data: session } = useSession();
	const { data } = useQuery(userSettingsQuery(session?.user.id));
	return data?.experimentalChat === true;
}

/** For choosing chat or terminal at launch: waits for the setting instead of reading "off" while it loads. */
export function useResolveAcpChatEnabled(): () => Promise<boolean> {
	const queryClient = useQueryClient();
	const userId = useSession().data?.user.id;
	return useCallback(
		() =>
			queryClient
				.ensureQueryData(userSettingsQuery(userId))
				.then((settings) => settings.experimentalChat)
				.catch(() => false),
		[queryClient, userId],
	);
}
