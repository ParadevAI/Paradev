import {
	emptySnapshot,
	normalizeMcpCall,
	outlineSnapshot,
} from "@superset/chat/core";
import {
	type DurableEvent,
	type Item,
	type ToolCall,
	toolCallSchema,
} from "@superset/chat/protocol";

type StoredEvent = { seq: number; event: DurableEvent };

/**
 * Stored events without tool call bodies, as the live chat's outline sends them.
 * An MCP call's status and error come from its output, so they are read first.
 */
export function outlineEvents(events: readonly StoredEvent[]): StoredEvent[] {
	const items = new Map<string, { item: Item; turnId: string }>();
	for (const { event } of events) {
		if (event.type !== "item") continue;
		if (!toolCallSchema.safeParse(event.item).success) continue;
		items.set(event.item.id, {
			item: normalizeMcpCall(event.item as ToolCall),
			turnId: event.turnId,
		});
	}
	const outlined = new Map(
		outlineSnapshot({ ...emptySnapshot(), items }).items.map(({ item }) => [
			item.id,
			item,
		]),
	);
	return events.map((stored) => {
		if (stored.event.type !== "item") return stored;
		const item = outlined.get(stored.event.item.id);
		return item ? { ...stored, event: { ...stored.event, item } } : stored;
	});
}
