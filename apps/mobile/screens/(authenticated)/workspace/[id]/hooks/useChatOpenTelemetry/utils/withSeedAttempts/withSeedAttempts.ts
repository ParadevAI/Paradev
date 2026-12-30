import type { SessionClient } from "@superset/chat/client";

/** `useChatSession` asks for the session once per try to load the chat. */
export function withSeedAttempts(
	client: SessionClient,
	onAttempt: () => void,
): SessionClient {
	return {
		...client,
		getSession: () => {
			onAttempt();
			return client.getSession();
		},
	};
}
