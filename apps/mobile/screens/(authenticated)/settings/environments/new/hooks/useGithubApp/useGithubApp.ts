import { useLingui } from "@lingui/react/macro";
import { githubAppSettingsUrl } from "@superset/shared/github-app-settings-url";
import type { RouterOutputs } from "@superset/trpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Alert } from "react-native";
import { showActionSheet } from "@/lib/action-sheet";
import { errorCopy } from "@/lib/errors";
import { apiClient } from "@/lib/trpc/client";
import { activeGithub } from "../../utils/activeGithub";
import { githubAppInstallUrl } from "../../utils/githubAppInstallUrl";
import {
	type AwaitedSync,
	awaitSync,
	syncPollMs,
} from "../../utils/syncPollMs";

export type GithubRepository =
	RouterOutputs["integration"]["github"]["listRepositories"][number];

/**
 * The organization's GitHub App installations, the repositories they see, and
 * the GitHub pages that change them. Those open in the in-app browser. iOS
 * says when it closes; elsewhere the app returning to the foreground reads
 * them again.
 */
export function useGithubApp(organizationId: string) {
	const { t } = useLingui();
	const queryClient = useQueryClient();
	const [awaited, setAwaited] = useState<AwaitedSync | null>(null);
	const queryKey = ["cloud", "github", "app", organizationId];

	const github = useQuery({
		queryKey,
		// The repositories come second, so a sync that has finished is in them.
		queryFn: async () => {
			const input = { organizationId };
			const { integration } = apiClient;
			const installations =
				await integration.github.listInstallations.query(input);
			if (installations.length === 0) return activeGithub(installations, []);
			return activeGithub(
				installations,
				await integration.github.listRepositories.query(input),
			);
		},
		refetchOnWindowFocus: "always",
		refetchInterval: ({ state }) =>
			syncPollMs(state.data?.installations ?? [], awaited, Date.now()),
	});
	const installations = github.data?.installations ?? [];
	const syncAllowed = useQuery({
		queryKey: ["cloud", "integration", "syncAllowed", organizationId],
		queryFn: () => apiClient.integration.syncAllowed.query({ organizationId }),
		enabled: github.isSuccess && installations.length === 0,
	});

	const refresh = () => queryClient.invalidateQueries({ queryKey });
	const open = useMutation({
		mutationFn: (url: string) => WebBrowser.openBrowserAsync(url),
		// GitHub reports a change to the API on its own, often after this page closes.
		onSuccess: () => setAwaited(awaitSync(installations, Date.now(), null)),
		onError: (error) => Alert.alert(errorCopy(error)),
		onSettled: refresh,
	});
	const sync = useMutation({
		mutationFn: () =>
			apiClient.integration.github.triggerSync.mutate({
				organizationId,
				checkAccess: true,
			}),
		// The sync can finish before this request does.
		onMutate: () => setAwaited(awaitSync(installations, Date.now(), "sent")),
		onError: (error) => {
			setAwaited((sent) => sent && { ...sent, request: "failed" });
			if (!github.data?.repositories.length) return;
			Alert.alert(
				t({ message: "Could not load repositories." }),
				errorCopy(error),
			);
		},
		onSettled: refresh,
	});

	const configure = () => {
		const [first, ...others] = installations;
		if (!first) return;
		if (others.length === 0) {
			open.mutate(githubAppSettingsUrl(first));
			return;
		}
		showActionSheet(
			{
				options: [
					...installations.map(({ accountLogin }) => accountLogin),
					t({ message: "Cancel" }),
				],
				cancelButtonIndex: installations.length,
			},
			(index) => {
				const chosen = installations[index];
				if (chosen) open.mutate(githubAppSettingsUrl(chosen));
			},
		);
	};

	return {
		github,
		awaited,
		syncAllowed,
		install: () => open.mutate(githubAppInstallUrl(organizationId)),
		configure,
		isOpening: open.isPending,
		sync: () => sync.mutate(),
		isSyncing: sync.isPending,
	};
}
