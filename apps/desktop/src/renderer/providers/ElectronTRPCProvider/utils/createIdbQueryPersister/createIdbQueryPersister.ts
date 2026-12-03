import type { DehydratedState } from "@tanstack/react-query";
import type {
	PersistedClient,
	Persister,
} from "@tanstack/react-query-persist-client";

export interface PersistedClientStorage {
	get: (key: string) => Promise<PersistedClient | undefined>;
	set: (key: string, value: PersistedClient) => Promise<void>;
	del: (key: string) => Promise<void>;
}

function signatureOf({ queries, mutations }: DehydratedState): string {
	const queryPart = queries
		.map((query) => `${query.queryHash}@${query.state.dataUpdatedAt}`)
		.join("\n");
	const mutationPart = mutations
		.map((mutation) => mutation.state.submittedAt)
		.join(",");
	return `${queryPart}|${mutationPart}`;
}

/**
 * Stores the dehydrated client as an object, so IndexedDB's structured clone
 * keeps Dates and no string is built on the main thread. A save runs only when
 * a persisted query got new data, at most once per `throttleMs`.
 */
export function createIdbQueryPersister({
	key,
	legacyKeys = [],
	storage,
	throttleMs,
}: {
	key: string;
	/** Keys earlier persisters wrote; removed on restore so they leave the disk. */
	legacyKeys?: string[];
	storage: PersistedClientStorage;
	throttleMs: number;
}): Persister {
	let savedSignature: string | undefined;
	let next: PersistedClient | undefined;
	let _timer: ReturnType<typeof setTimeout> | undefined;
	let lastSaveAt = Number.NEGATIVE_INFINITY;

	const save = () => {
		_timer = undefined;
		const client = next;
		next = undefined;
		if (!client) return;
		lastSaveAt = Date.now();
		storage.set(key, client).catch(() => {
			savedSignature = undefined;
		});
	};

	return {
		persistClient: (client) => {
			const signature = signatureOf(client.clientState);
			if (signature === savedSignature) return;
			savedSignature = signature;
			next = client;
			_timer ??= setTimeout(
				save,
				Math.max(0, lastSaveAt + throttleMs - Date.now()),
			);
		},
		restoreClient: async () => {
			await Promise.all(legacyKeys.map((legacyKey) => storage.del(legacyKey)));
			return storage.get(key);
		},
		removeClient: async () => {
			savedSignature = undefined;
			next = undefined;
			await storage.del(key);
		},
	};
}
