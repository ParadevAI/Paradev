import {
	missingPermissionMarker,
	readMissingPermission,
} from "@superset/shared/plugins/missing-permission";
import type { Cursor } from "../../protocol/cursor";
import type { SessionState, Turn } from "../../protocol/envelope";
import type { Item, ToolCall, ToolContent } from "../../protocol/items";
import { normalizeMcpCall, normalizeStoredItem } from "../mcpTool/mcpTool";
import {
	emptySnapshot,
	type SessionSnapshot,
	type StoredItem,
} from "../reducer/reducer";

export const OUTLINE_TITLE_CHARS = 200;

export type SessionOutline = {
	session: SessionState | null;
	turns: Turn[];
	items: StoredItem[];
	cursor: Cursor | null;
};

/** A chat shows a card for a missing permission, also for a call whose body it has not read yet. */
function outlineContent(content: readonly ToolContent[]): ToolContent[] {
	for (const part of content) {
		const failure =
			part.type === "text" ? readMissingPermission(part.text) : null;
		if (failure)
			return [{ type: "text", text: missingPermissionMarker(failure) }];
	}
	return [];
}

function outlineToolCall(item: ToolCall): ToolCall {
	const { rawInput: _rawInput, rawOutput: _rawOutput, ...rest } = item;
	return {
		...rest,
		title:
			item.title.length > OUTLINE_TITLE_CHARS
				? `${item.title.slice(0, OUTLINE_TITLE_CHARS)}…`
				: item.title,
		content: outlineContent(item.content),
		bodyOmitted: true,
	};
}

/** An item without its tool body. An MCP call's status and error come from its output, so they are read first. */
export function outlineItem(item: Item): Item {
	if (item.kind !== "tool_call") return item;
	const call = item as ToolCall;
	return Array.isArray(call.content) && typeof call.title === "string"
		? outlineToolCall(normalizeMcpCall(call))
		: item;
}

export function hasOmittedBody(item: Item): boolean {
	return item.kind === "tool_call" && item.bodyOmitted === true;
}

export function outlineSnapshot(snapshot: SessionSnapshot): SessionOutline {
	return {
		session: snapshot.session,
		turns: [...snapshot.turns.values()],
		items: [...snapshot.items.values()].map((stored) => ({
			...stored,
			item: outlineItem(stored.item),
		})),
		cursor: snapshot.cursor,
	};
}

export function snapshotFromOutline(outline: SessionOutline): SessionSnapshot {
	return {
		...emptySnapshot(),
		session: outline.session,
		turns: new Map(outline.turns.map((turn) => [turn.id, turn])),
		items: new Map(
			outline.items.map((stored) => [
				stored.item.id,
				normalizeStoredItem(stored, outline.session?.harness),
			]),
		),
		cursor: outline.cursor,
	};
}

/** Bodies from another copy of the chat: only for a call that ended there as it did here. */
export function withSettledBodies(
	snapshot: SessionSnapshot,
	bodies: readonly StoredItem[],
): SessionSnapshot {
	return withItemBodies(
		snapshot,
		bodies.filter(({ item }) => {
			if (item.kind !== "tool_call" || hasOmittedBody(item)) return false;
			const shown = snapshot.items.get(item.id)?.item;
			return (
				shown?.kind === "tool_call" &&
				(shown as ToolCall).status !== "running" &&
				(shown as ToolCall).status === (item as ToolCall).status
			);
		}),
	);
}

export function withItemBodies(
	snapshot: SessionSnapshot,
	bodies: readonly StoredItem[],
): SessionSnapshot {
	let items: Map<string, StoredItem> | null = null;
	for (const body of bodies) {
		const current = snapshot.items.get(body.item.id);
		if (!current || !hasOmittedBody(current.item)) continue;
		items ??= new Map(snapshot.items);
		items.set(
			body.item.id,
			normalizeStoredItem(body, snapshot.session?.harness),
		);
	}
	return items ? { ...snapshot, items } : snapshot;
}
