import { useQuery } from "@tanstack/react-query";
import { useOrgHosts } from "@/hooks/useOrgHosts";
import { useSession } from "@/lib/auth/client";
import {
	getHostServiceClientByUrl,
	hostServiceUrl,
} from "@/lib/host-service/client";
import { queryAnswer } from "@/lib/query";
import { apiClient } from "@/lib/trpc/client";
import { matchBranches } from "./utils/matchBranches";

const LIMIT = 50;
const CLOUD_STALE_MS = 60_000;

interface BranchPage {
	defaultBranch: string | null;
	items: Array<{ name: string }>;
}

/**
 * The branches a new session can start from: a host searches its own checkout,
 * and for a cloud workspace the API reads the repository's remote, whole, so
 * the search runs here.
 */
export function useBranchOptions({
	repositoryId,
	repositoryDefault,
	projectId,
	machineId,
	query,
}: {
	/** Set for a cloud workspace, which has no host to ask. */
	repositoryId: string | null;
	/** Its default branch, which stays on offer when the remote cannot be read. */
	repositoryDefault: string | null;
	projectId: string | null;
	machineId: string | null;
	query: string;
}) {
	const { data: session } = useSession();
	const organizationId = session?.session?.activeOrganizationId ?? null;
	const { query: hostsQuery } = useOrgHosts();
	const host = machineId
		? (hostsQuery.data?.find((entry) => entry.machineId === machineId) ?? null)
		: null;
	const hostUrl = host
		? hostServiceUrl(host.organizationId, host.machineId)
		: null;

	const hostBranches = useQuery({
		queryKey: ["host-service", "branches", hostUrl, projectId, query],
		enabled: repositoryId === null && projectId !== null && !!hostUrl,
		placeholderData: (previous) => previous,
		networkMode: "always" as const,
		queryFn: async (): Promise<BranchPage | null> => {
			if (!projectId || !hostUrl) return null;
			return getHostServiceClientByUrl(
				hostUrl,
			).workspaceCreation.searchBranches.query({
				projectId,
				query: query || undefined,
				limit: LIMIT,
				refresh: query === "",
			});
		},
	});
	const cloudBranches = useQuery({
		queryKey: ["cloud", "branches", organizationId, repositoryId],
		enabled: repositoryId !== null && organizationId !== null,
		staleTime: CLOUD_STALE_MS,
		retry: false,
		networkMode: "always" as const,
		queryFn: (): Promise<BranchPage> =>
			apiClient.cloudWorkspace.listBranches.query({
				organizationId: organizationId as string,
				repositoryId: repositoryId as string,
				checkAccess: true,
			}),
	});

	if (repositoryId !== null) {
		return {
			...(cloudBranches.data
				? matchBranches(cloudBranches.data, query, LIMIT)
				: { defaultBranch: repositoryDefault, branches: [] }),
			answer: queryAnswer([cloudBranches]),
			retry: () => void cloudBranches.refetch(),
		};
	}
	const { data } = hostBranches;
	return {
		defaultBranch: data?.defaultBranch ?? null,
		branches: (data?.items ?? [])
			.map((branch) => branch.name)
			.filter((name) => name !== data?.defaultBranch),
		answer: queryAnswer([hostsQuery, hostBranches]),
		retry: () =>
			void (hostsQuery.isLoadingError ? hostsQuery : hostBranches).refetch(),
	};
}
