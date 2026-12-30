import type { HostPresenceStatus } from "@/hooks/useHostsPresence";

export function hostLookup({
	found,
	listsPending,
	listsFailed,
	presenceStatus,
}: {
	found: boolean;
	listsPending: boolean;
	listsFailed: boolean;
	presenceStatus: HostPresenceStatus;
}): { isResolving: boolean; hostUnchecked: boolean } {
	const isResolving = !found && (listsPending || presenceStatus === "pending");
	return {
		isResolving,
		hostUnchecked:
			!found &&
			!isResolving &&
			(listsFailed || presenceStatus === "unavailable"),
	};
}
