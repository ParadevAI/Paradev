import { cloudTrpc } from "renderer/lib/cloud-trpc";

/** The organization's GitHub App installation and the person's own GitHub account. */
export function useGitHubConnection(organizationId: string, enabled: boolean) {
	// Both connections finish in the browser; coming back to the window is
	// when they appear.
	const installation = cloudTrpc.integration.github.getInstallation.useQuery(
		{ organizationId },
		{ enabled, refetchOnWindowFocus: "always" },
	);
	const githubUser = cloudTrpc.githubUser.get.useQuery(undefined, {
		enabled,
		refetchOnWindowFocus: "always",
	});

	const activeInstallation =
		installation.data && !installation.data.suspended
			? installation.data
			: null;

	return {
		activeInstallation,
		appInstalled: activeInstallation !== null,
		accountLogin: githubUser.data?.connection?.login ?? null,
		accountConnected: !!githubUser.data?.connection,
		accountAvailable: githubUser.data?.available !== false,
		isLoading: installation.isPending || githubUser.isPending,
		isError: installation.isError || githubUser.isError,
	};
}
