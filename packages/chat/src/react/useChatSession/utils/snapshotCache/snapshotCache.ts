import type { SessionSnapshot } from "../../../../core";
import { serializeCursor } from "../../../../protocol";
import { decodeSnapshot, encodeSnapshot } from "./utils/snapshotCodec";

/** Keeps snapshots past the app's life. With none set, the cache is memory only. */
export type SnapshotStorage = {
	/** Synchronous, so a chat's first render has it. */
	read(sessionId: string): string | null;
	/**
	 * `encode` may run later; null means nothing of the chat can be kept. A
	 * snapshot with the same `version` as the last one has the same content.
	 */
	write(
		sessionId: string,
		version: string | null,
		encode: () => string | null,
	): void;
	remove(sessionId: string): void;
};

const MAX_CACHED_SNAPSHOTS = 5;

const snapshots = new Map<string, SessionSnapshot>();
const primed = new Set<string>();
let storage: SnapshotStorage | null = null;

export function setSnapshotStorage(next: SnapshotStorage | null): void {
	storage = next;
}

export function cachedSnapshot(sessionId: string): SessionSnapshot | undefined {
	const held = snapshots.get(sessionId);
	if (held || !storage) return held;
	const text = storage.read(sessionId);
	if (text === null) return undefined;
	const saved = decodeSnapshot(text);
	if (!saved) {
		storage.remove(sessionId);
		return undefined;
	}
	holdSnapshot(sessionId, saved.snapshot);
	return saved.snapshot;
}

export function cacheSnapshot(
	sessionId: string,
	snapshot: SessionSnapshot,
): void {
	holdSnapshot(sessionId, snapshot);
	const version = snapshot.cursor && serializeCursor(snapshot.cursor);
	storage?.write(sessionId, version, () => encodeSnapshot(snapshot));
}

function holdSnapshot(sessionId: string, snapshot: SessionSnapshot): void {
	primed.delete(sessionId);
	snapshots.delete(sessionId);
	snapshots.set(sessionId, snapshot);
	for (const oldest of snapshots.keys()) {
		if (snapshots.size <= MAX_CACHED_SNAPSHOTS) break;
		snapshots.delete(oldest);
		primed.delete(oldest);
	}
}

/** A whole transcript, just read from the host: the next mount seeds from it instead of fetching. */
export function primeSnapshot(
	sessionId: string,
	snapshot: SessionSnapshot,
): void {
	cacheSnapshot(sessionId, snapshot);
	primed.add(sessionId);
}

export function takePrimedSnapshot(
	sessionId: string,
): SessionSnapshot | undefined {
	if (!primed.delete(sessionId)) return undefined;
	return snapshots.get(sessionId);
}

export function forgetSnapshot(sessionId: string): void {
	snapshots.delete(sessionId);
	primed.delete(sessionId);
	storage?.remove(sessionId);
}

/** Drops every snapshot in memory. The storage clears its own. */
export function clearSnapshots(): void {
	snapshots.clear();
	primed.clear();
}
