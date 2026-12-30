import type { SessionClient } from "@superset/chat/client";
import { prefetchChatSession } from "@superset/chat/react";

type Outline = ReturnType<SessionClient["getOutline"]>;

const underWay = new Map<string, Outline>();

/** Loads a chat's transcript before its screen mounts. */
export async function warmOutline(client: SessionClient): Promise<void> {
	const { sessionId } = client;
	const outline = client.getOutline();
	underWay.set(sessionId, outline);
	try {
		await prefetchChatSession({ ...client, getOutline: () => outline });
	} finally {
		if (underWay.get(sessionId) === outline) underWay.delete(sessionId);
	}
}

/** `client`, whose first read joins a warm-up still under way: a screen often mounts before it ends. */
export function withWarmOutline(client: SessionClient): SessionClient {
	return {
		...client,
		getOutline: () => {
			const outline = underWay.get(client.sessionId);
			if (!outline) return client.getOutline();
			underWay.delete(client.sessionId);
			return outline.catch(() => client.getOutline());
		},
	};
}
