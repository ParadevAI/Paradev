const MAX_ATTEMPTS = 3;
const RETRY_BASE_MS = 250;

/** `failed` can be asked for again; `missing` cannot: there is no body to read. */
export type ItemBodiesStatus = "ok" | "failed" | "missing";

export interface ItemBodyRequesterOptions {
	/**
	 * Reads the bodies and puts them where the rows read them. Resolves to the ids
	 * that have a body now; the rest have none. A rejection is tried again. The
	 * signal aborts on a reset, after which an answer must not be put anywhere.
	 */
	read: (
		itemIds: readonly string[],
		signal: AbortSignal,
	) => Promise<readonly string[]>;
	/** The error says these bodies can never be read, as with an API that is older than the read. */
	isFinal?: (error: unknown) => boolean;
	maxPerRequest: number;
	/** Runs `callback` after `delayMs`; returns its cancel. */
	wait?: (callback: () => void, delayMs: number) => () => void;
}

export interface ItemBodyRequester {
	request: (itemIds: readonly string[]) => void;
	/** Asks again for every body whose attempts ran out. */
	retry: () => void;
	/** Forgets every request; an answer still on its way does not count. */
	reset: () => void;
	getStatus: () => ItemBodiesStatus;
	subscribe: (listener: () => void) => () => void;
}

const timeoutWait = (callback: () => void, delayMs: number) => {
	const timer = setTimeout(callback, delayMs);
	return () => clearTimeout(timer);
};

/** Reads the tool bodies that rows ask for: one request for the rows that ask together, each body once. */
export function createItemBodyRequester({
	read,
	isFinal = () => false,
	maxPerRequest,
	wait = timeoutWait,
}: ItemBodyRequesterOptions): ItemBodyRequester {
	const asked = new Set<string>();
	const failed = new Set<string>();
	const missing = new Set<string>();
	const listeners = new Set<() => void>();
	const waits = new Set<() => void>();
	let queue: string[] = [];
	let round = new AbortController();
	let status: ItemBodiesStatus = "ok";

	const publish = () => {
		const next =
			failed.size > 0 ? "failed" : missing.size > 0 ? "missing" : "ok";
		if (next === status) return;
		status = next;
		for (const listener of listeners) listener();
	};

	const send = async (itemIds: readonly string[], attempt: number) => {
		const { signal } = round;
		let filled: ReadonlySet<string> = new Set();
		try {
			filled = new Set(await read(itemIds, signal));
		} catch (error) {
			if (signal.aborted) return;
			if (!isFinal(error)) {
				if (attempt < MAX_ATTEMPTS) {
					const cancel = wait(
						() => {
							waits.delete(cancel);
							void send(itemIds, attempt + 1);
						},
						RETRY_BASE_MS * 2 ** attempt,
					);
					waits.add(cancel);
					return;
				}
				for (const id of itemIds) {
					asked.delete(id);
					failed.add(id);
				}
				return publish();
			}
		}
		if (signal.aborted) return;
		for (const id of itemIds) {
			asked.delete(id);
			if (!filled.has(id)) missing.add(id);
		}
		publish();
	};

	const flush = () => {
		const itemIds = queue;
		queue = [];
		for (let start = 0; start < itemIds.length; start += maxPerRequest)
			void send(itemIds.slice(start, start + maxPerRequest), 1);
	};

	const request = (itemIds: readonly string[]) => {
		for (const id of itemIds) {
			if (asked.has(id) || missing.has(id)) continue;
			if (queue.length === 0) queueMicrotask(flush);
			asked.add(id);
			failed.delete(id);
			queue.push(id);
		}
		publish();
	};

	return {
		request,
		retry: () => request([...failed]),
		reset() {
			round.abort();
			round = new AbortController();
			queue = [];
			for (const cancel of waits) cancel();
			waits.clear();
			asked.clear();
			failed.clear();
			missing.clear();
			publish();
		},
		getStatus: () => status,
		subscribe(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	};
}
