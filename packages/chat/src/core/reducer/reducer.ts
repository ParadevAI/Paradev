import type { Cursor } from "../../protocol/cursor";
import type {
	DeltaChannel,
	DurableEvent,
	Envelope,
	SessionState,
	Turn,
} from "../../protocol/envelope";
import {
	isDeltaEnvelope,
	isDurableEnvelope,
	isResetEnvelope,
} from "../../protocol/envelope";
import type { Item } from "../../protocol/items";
import { normalizeStoredItem } from "../mcpTool/mcpTool";
import { parseAgentReply } from "../replyMetadata/parseAgentReply";

export type StoredItem = {
	item: Item;
	turnId: string;
};

export type SessionSnapshot = {
	session: SessionState | null;
	turns: ReadonlyMap<string, Turn>;
	items: ReadonlyMap<string, StoredItem>;
	liveStreams: ReadonlyMap<string, string>;
	cursor: Cursor | null;
	pendingReset: string | null;
};

export function emptySnapshot(): SessionSnapshot {
	return {
		session: null,
		turns: new Map(),
		items: new Map(),
		liveStreams: new Map(),
		cursor: null,
		pendingReset: null,
	};
}

type MapKey = "turns" | "items" | "liveStreams";

type Draft = {
	base: SessionSnapshot;
	session: SessionState | null;
	cursor: Cursor | null;
	pendingReset: string | null;
	turns?: Map<string, Turn>;
	items?: Map<string, StoredItem>;
	liveStreams?: Map<string, string>;
};

function startDraft(base: SessionSnapshot): Draft {
	return {
		base,
		session: base.session,
		cursor: base.cursor,
		pendingReset: base.pendingReset,
	};
}

function readable<K extends MapKey>(draft: Draft, key: K): SessionSnapshot[K] {
	return (draft[key] ?? draft.base[key]) as SessionSnapshot[K];
}

function writable<K extends MapKey>(
	draft: Draft,
	key: K,
): NonNullable<Draft[K]> {
	if (!draft[key]) {
		(draft as Record<MapKey, unknown>)[key] = new Map(
			draft.base[key] as ReadonlyMap<string, unknown>,
		);
	}
	return draft[key] as NonNullable<Draft[K]>;
}

function finishDraft(draft: Draft): SessionSnapshot {
	return {
		session: draft.session,
		turns: readable(draft, "turns"),
		items: readable(draft, "items"),
		liveStreams: readable(draft, "liveStreams"),
		cursor: draft.cursor,
		pendingReset: draft.pendingReset,
	};
}

function streamKey(channel: DeltaChannel, itemId: string): string {
	return `${channel}:${itemId}`;
}

function snapshotTextFor(channel: DeltaChannel, item: Item): string {
	if (
		channel === "text" &&
		(item.kind === "agent_message" || item.kind === "reasoning")
	) {
		const text = (item as { text?: unknown }).text;
		if (typeof text === "string") return text;
	}
	return "";
}

function applyDurable(draft: Draft, event: DurableEvent): void {
	switch (event.type) {
		case "item": {
			const stored = { item: event.item, turnId: event.turnId };
			writable(draft, "items").set(
				event.item.id,
				normalizeStoredItem(stored, draft.session?.harness),
			);
			for (const channel of ["text", "tool_input", "terminal"] as const) {
				const key = streamKey(channel, event.item.id);
				if (readable(draft, "liveStreams").has(key)) {
					writable(draft, "liveStreams").delete(key);
				}
			}
			return;
		}
		case "turn": {
			writable(draft, "turns").set(event.turn.id, event.turn);
			return;
		}
		case "session": {
			if (!draft.session) {
				for (const [id, stored] of readable(draft, "items")) {
					const restored = normalizeStoredItem(stored, event.session.harness);
					if (restored !== stored) writable(draft, "items").set(id, restored);
				}
			}
			draft.session = event.session;
			const live = new Set(
				(event.session.backgroundTasks ?? []).map((task) =>
					streamKey("background", task.id),
				),
			);
			for (const key of [...readable(draft, "liveStreams").keys()]) {
				if (key.startsWith("background:") && !live.has(key))
					writable(draft, "liveStreams").delete(key);
			}
			return;
		}
	}
}

function applyEnvelope(draft: Draft, envelope: Envelope): void {
	if (isResetEnvelope(envelope)) {
		draft.pendingReset = envelope.reset.reason;
		return;
	}

	if (isDurableEnvelope(envelope)) {
		if (draft.cursor && draft.cursor.epoch !== envelope.cursor.epoch) {
			draft.pendingReset = "epoch_changed";
			return;
		}
		applyDurable(draft, envelope.event);
		if (!draft.cursor || envelope.cursor.seq > draft.cursor.seq) {
			draft.cursor = envelope.cursor;
		}
		return;
	}

	if (isDeltaEnvelope(envelope)) {
		const delta = envelope.delta;
		const key = streamKey(delta.type, delta.itemId);
		const streams = writable(draft, "liveStreams");
		if (delta.type === "background") {
			streams.set(key, delta.append);
			return;
		}
		const existing = streams.get(key);
		if (existing !== undefined) {
			streams.set(key, existing + delta.append);
			return;
		}
		const stored = readable(draft, "items").get(delta.itemId);
		const base = stored ? snapshotTextFor(delta.type, stored.item) : "";
		streams.set(key, base + delta.append);
	}
}

export function reduceMany(
	prev: SessionSnapshot,
	envelopes: Iterable<Envelope>,
): SessionSnapshot {
	let draft: Draft | null = null;
	for (const envelope of envelopes) {
		draft ??= startDraft(prev);
		applyEnvelope(draft, envelope);
	}
	return draft ? finishDraft(draft) : prev;
}

export function reduce(
	prev: SessionSnapshot,
	envelope: Envelope,
): SessionSnapshot {
	return reduceMany(prev, [envelope]);
}

export function liveStream(
	snapshot: SessionSnapshot,
	channel: DeltaChannel,
	itemId: string,
): string | undefined {
	return snapshot.liveStreams.get(streamKey(channel, itemId));
}

type AgentReply = ReturnType<typeof parseAgentReply>;

const parsedReplies = new WeakMap<
	Item,
	{
		source: string;
		harness: string | undefined;
		streaming: boolean;
		reply: AgentReply;
	}
>();

function sourceText(snapshot: SessionSnapshot, itemId: string): string {
	const item = snapshot.items.get(itemId)?.item;
	return (
		liveStream(snapshot, "text", itemId) ??
		(item ? snapshotTextFor("text", item) : "")
	);
}

/** The same object until the message's own text, turn state or harness changes. */
export function agentReply(
	snapshot: SessionSnapshot,
	itemId: string,
): AgentReply | undefined {
	const stored = snapshot.items.get(itemId);
	if (stored?.item.kind !== "agent_message") return undefined;
	const { item, turnId } = stored;
	const source = sourceText(snapshot, itemId);
	const harness = snapshot.session?.harness;
	const turn = snapshot.turns.get(turnId);
	const streaming = turn
		? turn.status === "running" && item.completedAtMs === undefined
		: liveStream(snapshot, "text", itemId) !== undefined;
	const cached = parsedReplies.get(item);
	if (
		cached?.source === source &&
		cached.harness === harness &&
		cached.streaming === streaming
	)
		return cached.reply;
	const reply = parseAgentReply(source, harness, streaming);
	parsedReplies.set(item, { source, harness, streaming, reply });
	return reply;
}

export function displayText(snapshot: SessionSnapshot, itemId: string): string {
	return agentReply(snapshot, itemId)?.text ?? sourceText(snapshot, itemId);
}
