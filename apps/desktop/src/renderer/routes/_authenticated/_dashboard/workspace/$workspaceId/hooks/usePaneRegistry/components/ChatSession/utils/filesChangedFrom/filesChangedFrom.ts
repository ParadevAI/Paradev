import {
	changedPaths,
	type SessionSnapshot,
	type TurnGroup,
} from "@superset/chat/core";
import type { Item, ToolCall } from "@superset/chat/protocol";

/** How many files the agent changed from `itemId` on: a rewind leaves them as they are. */
export function filesChangedFrom(
	groups: TurnGroup[],
	itemId: string,
	items: SessionSnapshot["items"],
): number {
	const after = new Set<string>();
	const paths = new Set<string>();
	const count = (item: Item) => {
		after.add(item.id);
		if (item.kind !== "tool_call") return;
		for (const path of changedPaths(item as ToolCall)) paths.add(path);
	};
	let reached = false;
	for (const group of groups) {
		for (const entry of group.entries) {
			if (entry.kind === "tool_run") {
				if (reached) for (const call of entry.items) count(call);
			} else if (entry.item.id === itemId) reached = true;
			else if (reached) count(entry.item);
		}
	}
	const isNested = (id: string | undefined): boolean =>
		id !== undefined &&
		(after.has(id) || isNested(items.get(id)?.item.parentItemId));
	for (const { item } of items.values())
		if (!after.has(item.id) && isNested(item.parentItemId)) count(item);
	return paths.size;
}
