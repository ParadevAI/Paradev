import { z } from "zod";
import type { SessionSnapshot, StoredItem } from "../../../../../../core";
import { outlineSnapshot, snapshotFromOutline } from "../../../../../../core";
import {
	type Cursor,
	cursorSchema,
	type Item,
	isKnownItem,
	knownItemSchema,
	sessionStateSchema,
	turnSchema,
	unknownItemSchema,
} from "../../../../../../protocol";

const FORMAT_VERSION = 2;

/**
 * A chat's first render reads and parses this much on its thread. In production
 * nine chats in ten have at most 389 items, which at about 500 characters each
 * fit whole; a longer chat keeps its newest items, many screens of them.
 */
const MAX_CHARS = 200_000;

const savedChatSchema = z.object({
	v: z.literal(FORMAT_VERSION),
	outline: z.object({
		session: sessionStateSchema.nullable(),
		turns: z.array(turnSchema),
		items: z.array(
			z.object({
				turnId: z.string(),
				item: z.union([
					knownItemSchema,
					unknownItemSchema.refine((item) => !isKnownItem(item)),
				]),
			}),
		),
		cursor: cursorSchema.nullable(),
	}),
	reaches: cursorSchema.nullable(),
	cut: z.boolean(),
});
type SavedChat = z.infer<typeof savedChatSchema>;

export type DecodedSnapshot = {
	/** Its cursor is null when the copy lacks something no later event brings back, so it cannot stream on. */
	snapshot: SessionSnapshot;
	/** The newest event in the copy, also when it cannot stream on from there. */
	reaches: Cursor | null;
	/** Older items or turns were left out to fit the cap. */
	cut: boolean;
};

type Approval = Item & { status?: unknown; link?: unknown; detail?: unknown };

/** An approval's link can carry a sign-in token, and its detail is a tool body. */
function savedItem(item: Item): Item {
	if (item.kind !== "approval_request") return item;
	const { link: _link, detail: _detail, ...rest } = item as Approval;
	return rest;
}

function losesWhatItShows(item: Item): boolean {
	if (item.kind !== "approval_request") return false;
	const { status, link, detail } = item as Approval;
	return status === "pending" && (link !== undefined || detail !== undefined);
}

/** The durable part of a chat with no tool bodies, in at most `maxChars`; null when not even its newest item fits. */
export function encodeSnapshot(
	snapshot: SessionSnapshot,
	maxChars = MAX_CHARS,
): string | null {
	const outline = outlineSnapshot(snapshot);
	const empty: SavedChat = {
		v: FORMAT_VERSION,
		outline: { ...outline, turns: [], items: [] },
		reaches: outline.cursor,
		cut: false,
	};
	let room = maxChars - JSON.stringify(empty).length;
	const fits = (...added: unknown[]) => {
		room -= JSON.stringify(added).length;
		return room >= 0;
	};

	const items: StoredItem[] = [];
	const keptTurns = new Set<string>();
	for (const { item, turnId } of outline.items.reverse()) {
		const stored = { item: savedItem(item), turnId };
		const turn = keptTurns.has(turnId) ? null : snapshot.turns.get(turnId);
		if (!(turn ? fits(stored, turn) : fits(stored))) break;
		items.push(stored);
		keptTurns.add(turnId);
	}
	if (items.length === 0) return null;

	const turnsWithItems = new Set(outline.items.map(({ turnId }) => turnId));
	for (const turn of [...outline.turns].reverse()) {
		if (turnsWithItems.has(turn.id)) continue;
		if (!fits(turn)) break;
		keptTurns.add(turn.id);
	}

	const turns = outline.turns.filter(({ id }) => keptTurns.has(id));
	const cut =
		items.length < outline.items.length || turns.length < outline.turns.length;
	const canStreamOn =
		!cut && !outline.items.some(({ item }) => losesWhatItShows(item));
	const saved: SavedChat = {
		...empty,
		outline: {
			...outline,
			turns,
			items: items.reverse(),
			cursor: canStreamOn ? outline.cursor : null,
		},
		cut,
	};
	return JSON.stringify(saved);
}

/** Null for a text this version of the app did not write, or cannot show. */
export function decodeSnapshot(text: string): DecodedSnapshot | null {
	try {
		const { outline, reaches, cut } = savedChatSchema.parse(JSON.parse(text));
		return { snapshot: snapshotFromOutline(outline), reaches, cut };
	} catch {
		return null;
	}
}
