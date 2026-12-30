import type { RouterOutputs } from "@superset/trpc";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/trpc/client";

export type GithubRepository =
	RouterOutputs["integration"]["github"]["listRepositories"][number];

/** The repositories the GitHub App can see, read again after each sync. */
export function useGithubRepositories({
	organizationId,
	lastSyncedAt,
	enabled,
}: {
	organizationId: string;
	lastSyncedAt: Date | null;
	enabled: boolean;
}) {
	return useQuery({
		queryKey: [
			"cloud",
			"github",
			"repositories",
			organizationId,
			lastSyncedAt?.getTime() ?? null,
		],
		queryFn: () =>
			apiClient.integration.github.listRepositories.query({ organizationId }),
		enabled,
		placeholderData: keepPreviousData,
		refetchOnWindowFocus: "always",
	});
}
