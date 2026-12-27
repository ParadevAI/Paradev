import { navigationQueryOptions } from "@/hooks/navigationQueryOptions";
import type { HostPresence } from "../../useHostsPresence";

export const PRESENCE_REFETCH_INTERVAL_MS = 30_000;

type Presence = Map<string, HostPresence>;

/**
 * Structural sharing cannot see into a Map, so an unchanged answer is kept
 * here. The relay moves `lastSeenAt` on every host ping, and it is only shown
 * for an offline host, so an online host that is still online is unchanged.
 */
export function keepSamePresence(
	previous: Presence | undefined,
	next: Presence,
): Presence {
	if (!previous || previous.size !== next.size) return next;
	for (const [machineId, info] of next) {
		const old = previous.get(machineId);
		if (!old || old.online !== info.online) return next;
		if (!info.online && old.lastSeenAt !== info.lastSeenAt) return next;
	}
	return previous;
}

/**
 * Sticky until a success: react-query zeroes failureCount as each fetch
 * starts, so it alone flips "unavailable" back to "pending" on every retry.
 */
export function hasFailedSinceSuccess(result: {
	failureCount: number;
	errorUpdatedAt: number;
	dataUpdatedAt: number;
}): boolean {
	return (
		result.failureCount > 0 || result.errorUpdatedAt > result.dataUpdatedAt
	);
}

/**
 * Every row of a list subscribes, so a poll that answers the same presence
 * must not notify: data keeps its identity, and the timestamps that change on
 * every answer are read without being subscribed to.
 */
export function presenceQueryOptions({
	relayUrl,
	routingKeys,
	enabled,
	queryFn,
}: {
	relayUrl: string | undefined;
	routingKeys: string[];
	enabled: boolean;
	queryFn: (context: { signal: AbortSignal }) => Promise<Presence>;
}) {
	return {
		queryKey: ["hosts-presence", relayUrl, routingKeys.join(",")],
		enabled,
		...navigationQueryOptions,
		refetchOnMount: (query: { state: { data?: Presence } }) => {
			const presence = query.state.data;
			if (!presence || presence.size < routingKeys.length)
				return "always" as const;
			for (const host of presence.values()) {
				if (!host.online) return "always" as const;
			}
			return true as const;
		},
		refetchInterval: PRESENCE_REFETCH_INTERVAL_MS,
		structuralSharing: (previous: unknown, next: unknown) =>
			keepSamePresence(previous as Presence | undefined, next as Presence),
		notifyOnChangeProps: ["data", "failureCount", "status"] as (
			| "data"
			| "failureCount"
			| "status"
		)[],
		queryFn,
	};
}
