import type { SessionClient } from "@superset/chat/client";
import {
	reduceMany,
	type SessionSnapshot,
	snapshotFromOutline,
} from "@superset/chat/core";
import {
	type Cursor,
	type DurableEnvelope,
	isDurableEnvelope,
	serializeCursor,
} from "@superset/chat/protocol";
import { cachedSnapshot, encodeSnapshot } from "@superset/chat/react";

const openChats = new Set<() => void>();

/** Saves every chat that is streaming, for an app that can be closed without leaving the chat. */
export function saveOpenChats(): void {
	for (const save of openChats) save();
}

function isAfter(cursor: Cursor, from: Cursor | null): boolean {
	return !from || (cursor.epoch === from.epoch && cursor.seq > from.seq);
}

function isAt(cursor: Cursor | null | undefined, at: Cursor | null): boolean {
	return !!cursor && cursor.epoch === at?.epoch && cursor.seq === at.seq;
}

function subjectOf({ event }: DurableEnvelope): string {
	if (event.type === "item") return `item:${event.item.id}`;
	if (event.type === "turn") return `turn:${event.turn.id}`;
	return event.type;
}

/** `client`, with the transcript it loads and streams handed to `write`. */
export function withSavedTranscript(
	client: SessionClient,
	write: (
		sessionId: string,
		version: string | null,
		encode: () => string | null,
	) => void,
): SessionClient {
	const { sessionId } = client;
	/** What the streamed envelopes go on top of; null while events can be missing between the two. */
	let loaded: { cursor: Cursor | null; read: () => SessionSnapshot } | null =
		null;
	let resets = 0;
	/** The newest envelope of each item, turn and session, so a long stream holds no old versions. */
	const streamed = new Map<string, DurableEnvelope>();

	const save = () => {
		if (!loaded) return;
		const base = loaded;
		const envelopes = [...streamed.values()];
		const newest = envelopes
			.map(({ cursor }) => cursor)
			.filter((cursor) => isAfter(cursor, base.cursor))
			.reduce((a, b) => (a && a.seq > b.seq ? a : b), base.cursor);
		write(sessionId, newest && serializeCursor(newest), () => {
			const snapshot = base.read();
			return encodeSnapshot(
				reduceMany(
					snapshot,
					envelopes.filter(({ cursor }) => isAfter(cursor, snapshot.cursor)),
				),
			);
		});
	};

	return {
		...client,
		getOutline: async () => {
			const resetsBefore = resets;
			const result = await client.getOutline();
			if (result.ok && resets === resetsBefore) {
				const { outline } = result;
				loaded = {
					cursor: outline.cursor,
					read: () => snapshotFromOutline(outline),
				};
				save();
			}
			return result;
		},
		subscribe: (options) => {
			const since = options.since ?? null;
			if (!isAt(loaded?.cursor, since)) {
				const seed = cachedSnapshot(sessionId);
				loaded =
					seed && isAt(seed.cursor, since)
						? { cursor: since, read: () => seed }
						: null;
			}
			streamed.clear();
			openChats.add(save);
			const stream = client.subscribe({
				...options,
				onEnvelope: (envelope) => {
					if (isDurableEnvelope(envelope))
						streamed.set(subjectOf(envelope), envelope);
					options.onEnvelope(envelope);
				},
				onReset: (reason) => {
					resets += 1;
					loaded = null;
					streamed.clear();
					options.onReset?.(reason);
				},
			});
			return {
				...stream,
				close: () => {
					openChats.delete(save);
					stream.close();
				},
			};
		},
	};
}
