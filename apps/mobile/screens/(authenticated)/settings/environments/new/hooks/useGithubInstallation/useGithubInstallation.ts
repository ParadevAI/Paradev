import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Alert } from "react-native";
import { errorCopy } from "@/lib/errors";
import { apiClient } from "@/lib/trpc/client";
import {
	githubAppInstallUrl,
	githubAppSettingsUrl,
} from "../../utils/githubAppUrls";

const SYNC_POLL_MS = 3_000;
const SYNC_WAIT_MS = 45_000;

/**
 * The organization's GitHub App installation, and the GitHub pages that change
 * it. Those open in the in-app browser. iOS says when it closes; elsewhere the
 * app returning to the foreground re-reads the installation.
 */
export function useGithubInstallation(organizationId: string) {
	const queryClient = useQueryClient();
	const [pollUntil, setPollUntil] = useState(0);
	const queryKey = ["cloud", "github", "installation", organizationId];
	const query = useQuery({
		queryKey,
		queryFn: () =>
			apiClient.integration.github.getInstallation.query({ organizationId }),
		refetchOnWindowFocus: "always",
		refetchInterval: ({ state }) =>
			(state.data && state.data.lastSyncedAt === null) || Date.now() < pollUntil
				? SYNC_POLL_MS
				: false,
	});
	const installation = query.data && !query.data.suspended ? query.data : null;
	// The install page sends an organization that may not sync to a page that
	// sells a plan, which the app must not open.
	const syncAllowed = useQuery({
		queryKey: ["cloud", "integration", "syncAllowed", organizationId],
		queryFn: () => apiClient.integration.syncAllowed.query({ organizationId }),
		enabled: query.isSuccess && installation === null,
	});

	const refresh = () => queryClient.invalidateQueries({ queryKey });
	const open = useMutation({
		mutationFn: (url: string) => WebBrowser.openBrowserAsync(url),
		onError: (error) => Alert.alert(errorCopy(error)),
		onSettled: refresh,
	});
	const sync = useMutation({
		mutationFn: () =>
			apiClient.integration.github.triggerSync.mutate({ organizationId }),
		onSuccess: () => setPollUntil(Date.now() + SYNC_WAIT_MS),
		onError: (error) => Alert.alert(errorCopy(error)),
		onSettled: refresh,
	});

	return {
		query,
		installation,
		syncAllowed,
		install: () => open.mutate(githubAppInstallUrl(organizationId)),
		configure: () => {
			if (installation) open.mutate(githubAppSettingsUrl(installation));
		},
		isOpening: open.isPending,
		sync: () => sync.mutate(),
		isSyncing: sync.isPending,
	};
}
