import type { SessionClient } from "@superset/chat/client";
import type { Cursor } from "@superset/chat/protocol";

/** Counts each try of `useChatSession` to load the chat: an outline read, or a stream that resumes the cached copy. */
export function withSeedAttempts(
	client: SessionClient,
	onAttempt: () => void,
): SessionClient {
	let hasRead = false;
	let cachedCursor: Cursor | null = null;
	return {
		...client,
		getOutline: () => {
			hasRead = true;
			onAttempt();
			return client.getOutline();
		},
		subscribe: (options) => {
			const since = options.since ?? null;
			if (!hasRead) cachedCursor = since;
			// A read brings a cursor of its own; every resume passes the cached one again.
			const resumes = since !== null && since === cachedCursor;
			if (!hasRead || resumes) onAttempt();
			return client.subscribe(options);
		},
	};
}
