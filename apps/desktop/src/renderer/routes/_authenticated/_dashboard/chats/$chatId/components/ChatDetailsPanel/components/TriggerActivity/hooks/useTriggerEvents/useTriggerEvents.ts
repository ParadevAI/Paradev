import type { RouterOutputs } from "@superset/trpc";
import { useMemo } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import {
	type SubscribeToSignals,
	useTriggerSignals,
} from "../../../../hooks/useTriggerSignals";

export type TriggerEvent =
	RouterOutputs["chats"]["devAutomations"]["eventsForChat"]["events"][number];

interface UseTriggerEventsOptions {
	chatId: string;
	/** A trigger's id, or "tasks" for the built-in Task updates. */
	triggerId: string;
	/** Only this Dev's; every Dev's when null. */
	devId: string | null;
	subscribe: SubscribeToSignals;
	reloadDelayMs?: number;
}

/** What came in on one trigger, newest first, a page at a time. */
export function useTriggerEvents({
	chatId,
	triggerId,
	devId,
	subscribe,
	reloadDelayMs,
}: UseTriggerEventsOptions) {
	const query = cloudTrpc.chats.devAutomations.eventsForChat.useInfiniteQuery(
		{ chatId, triggerId, devId: devId ?? undefined },
		{
			getNextPageParam: (page) => page.nextCursor,
			staleTime: 0,
			refetchOnWindowFocus: false,
		},
	);
	useTriggerSignals({
		chatId,
		subscribe,
		onChange: query.refetch,
		delayMs: reloadDelayMs,
	});
	const { data } = query;
	const events = useMemo(() => {
		if (!data) return undefined;
		const byId = new Map(
			data.pages.flatMap((page) =>
				page.events.map((event) => [event.id, event] as const),
			),
		);
		return [...byId.values()];
	}, [data]);
	return { ...query, events };
}
