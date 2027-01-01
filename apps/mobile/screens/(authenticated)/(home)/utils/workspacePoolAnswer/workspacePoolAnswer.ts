import type { HostPresenceStatus } from "@/hooks/useHostsPresence";
import type { HostWorkspacesState } from "@/hooks/useHostWorkspaces";
import { type QueryAnswer, queryAnswer } from "@/lib/query";
import { placeStatus } from "@/screens/(authenticated)/(home)/utils/placeStatus";

/** Whether every list in scope could be read. An offline machine is not asked. */
export function workspacePoolAnswer({
	roster,
	cloud,
	hosts,
	presenceStatus,
}: {
	/** The list of machines; null when only Cloud is in scope. */
	roster: { isLoading: boolean; isLoadingError: boolean } | null;
	/** The Cloud list on show; null when Cloud is not in scope. */
	cloud: { isReady: boolean; failed: boolean } | null;
	hosts: readonly {
		isOnline: boolean;
		state: HostWorkspacesState | undefined;
	}[];
	presenceStatus: HostPresenceStatus;
}): QueryAnswer {
	return queryAnswer([
		...(roster ? [roster] : []),
		...(cloud
			? [{ isLoading: !cloud.isReady, isLoadingError: cloud.failed }]
			: []),
		...hosts
			.filter(({ state }) => !state?.workspaces.length)
			.map(({ isOnline, state }) => {
				const status = placeStatus(isOnline, presenceStatus, state?.failed);
				return {
					isLoading:
						status === "pending" || (status === "online" && !state?.isReady),
					isLoadingError: status === "unknown",
				};
			}),
	]);
}
