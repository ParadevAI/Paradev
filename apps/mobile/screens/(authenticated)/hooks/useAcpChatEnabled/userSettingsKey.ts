import type { QueryClient } from "@tanstack/react-query";
import type { apiClient } from "@/lib/trpc/client";

export function userSettingsKey(userId: string | undefined) {
	return ["cloud", "userSettings", "get", userId] as const;
}

export function updateCachedUserSettings(
	client: QueryClient,
	userId: string | undefined,
	settings: Awaited<ReturnType<typeof apiClient.userSettings.get.query>>,
) {
	// A save can finish after logout. Never recreate the departing user's cache.
	return (
		client.setQueriesData(
			{ queryKey: userSettingsKey(userId), exact: true },
			settings,
		).length > 0
	);
}
