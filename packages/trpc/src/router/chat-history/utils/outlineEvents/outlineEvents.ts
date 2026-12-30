import { outlineItem } from "@superset/chat/core";
import type { DurableEvent } from "@superset/chat/protocol";

/** Stored events without tool call bodies, as the live chat's outline sends them. */
export function outlineEvents<Stored extends { event: DurableEvent }>(
	events: readonly Stored[],
): Stored[] {
	return events.map((stored) =>
		stored.event.type === "item"
			? {
					...stored,
					event: { ...stored.event, item: outlineItem(stored.event.item) },
				}
			: stored,
	);
}
