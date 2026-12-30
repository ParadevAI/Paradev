import type { SessionOutline, SessionSnapshot } from "../../../../../../core";
import { emptySnapshot, outlineSnapshot } from "../../../../../../core";
import type { Item } from "../../../../../../protocol/items";

/** Bump when a saved snapshot can no longer be read as it is written. */
const FORMAT_VERSION = 1;
const MAX_CHARS = 2_000_000;

type SavedSnapshot = SessionOutline & { v: number };

/** An approval's link can carry a sign-in token, and its detail is a tool body. */
function savedItem(item: Item): Item {
	if (item.kind !== "approval_request") return item;
	const {
		link: _link,
		detail: _detail,
		...rest
	} = item as Item & {
		link?: unknown;
		detail?: unknown;
	};
	return rest;
}

/** The durable part of a chat with no tool bodies, cut to its newest items; null when not even one fits. */
export function encodeSnapshot(
	snapshot: SessionSnapshot,
	maxChars = MAX_CHARS,
): string | null {
	const outline = outlineSnapshot(snapshot);
	const session = JSON.stringify(outline.session);
	const cursor = JSON.stringify(outline.cursor);
	const turnsWithItems = new Set(outline.items.map(({ turnId }) => turnId));
	const keptTurns = new Set(
		outline.turns.map(({ id }) => id).filter((id) => !turnsWithItems.has(id)),
	);
	const items: string[] = [];
	let room = maxChars - session.length;
	for (const { item, turnId } of outline.items.reverse()) {
		const text = JSON.stringify({ item: savedItem(item), turnId });
		room -= text.length;
		if (!keptTurns.has(turnId))
			room -= JSON.stringify(snapshot.turns.get(turnId) ?? null).length;
		if (room < 0) break;
		items.push(text);
		keptTurns.add(turnId);
	}
	if (items.length === 0) return null;
	const turns = JSON.stringify(
		outline.turns.filter(({ id }) => keptTurns.has(id)),
	);
	return `{"v":${FORMAT_VERSION},"session":${session},"cursor":${cursor},"turns":${turns},"items":[${items.reverse().join(",")}]}`;
}

export function decodeSnapshot(text: string): SessionSnapshot | null {
	try {
		const saved = JSON.parse(text) as SavedSnapshot;
		if (saved.v !== FORMAT_VERSION) return null;
		return {
			...emptySnapshot(),
			session: saved.session,
			cursor: saved.cursor,
			turns: new Map(saved.turns.map((turn) => [turn.id, turn])),
			items: new Map(saved.items.map((stored) => [stored.item.id, stored])),
		};
	} catch {
		return null;
	}
}
