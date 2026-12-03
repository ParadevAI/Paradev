import type {
	PersistedClient,
	Persister,
} from "@tanstack/react-query-persist-client";

type ClientState = PersistedClient["clientState"];

function sameQueries(previous: ClientState, next: ClientState): boolean {
	if (previous.mutations.length > 0 || next.mutations.length > 0) return false;
	if (previous.queries.length !== next.queries.length) return false;
	return next.queries.every((query, index) => {
		const before = previous.queries[index];
		return (
			before?.queryHash === query.queryHash &&
			before.state.data === query.state.data &&
			before.state.status === query.state.status
		);
	});
}

// A refetch that returns equal data keeps the same object, so identity tells
// whether a write would store anything new. `maxSkipMs` keeps the stored
// timestamp inside the restore max age.
export function skipUnchangedPersist(
	persister: Persister,
	{ maxSkipMs, now = Date.now }: { maxSkipMs: number; now?: () => number },
): Persister {
	let written: ClientState | null = null;
	let writtenAt = 0;
	return {
		...persister,
		persistClient: (client) => {
			const time = now();
			if (
				written &&
				time - writtenAt < maxSkipMs &&
				sameQueries(written, client.clientState)
			) {
				return;
			}
			written = client.clientState;
			writtenAt = time;
			return persister.persistClient(client);
		},
	};
}
