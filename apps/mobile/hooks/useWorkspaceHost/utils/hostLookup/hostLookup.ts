import type { HostPresenceStatus } from "@/hooks/useHostsPresence";

export function hostLookup({
	found,
	listsPending,
	presenceStatus,
}: {
	found: boolean;
	listsPending: boolean;
	presenceStatus: HostPresenceStatus;
}): { isResolving: boolean; hostUnchecked: boolean } {
	const isResolving = !found && (listsPending || presenceStatus === "pending");
	return {
		isResolving,
		hostUnchecked: !found && !isResolving && presenceStatus === "unavailable",
	};
}
