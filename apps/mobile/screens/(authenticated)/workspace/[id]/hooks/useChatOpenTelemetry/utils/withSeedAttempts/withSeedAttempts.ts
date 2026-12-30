import type { SessionClient } from "@superset/chat/client";

/** Counts each try of `useChatSession` to load the chat: an outline read, or a stream that starts with no read before it. */
export function withSeedAttempts(
	client: SessionClient,
	onAttempt: () => void,
): SessionClient {
	let seeded = false;
	return {
		...client,
		getOutline: async () => {
			onAttempt();
			seeded = false;
			const result = await client.getOutline();
			seeded = result.ok;
			return result;
		},
		getSession: async () => {
			const answer = await client.getSession();
			seeded = true;
			return answer;
		},
		subscribe: (options) => {
			if (!seeded) onAttempt();
			seeded = false;
			return client.subscribe(options);
		},
	};
}
