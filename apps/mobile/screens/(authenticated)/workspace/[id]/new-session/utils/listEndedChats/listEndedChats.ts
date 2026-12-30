import type { ChatTransport } from "@superset/chat/client";
import { isChatNotServed } from "@/lib/chat/notServed";

const LIST_LIMIT = 20;
const SHOWN_LIMIT = 5;

/** The workspace's chats whose agent has stopped and can be resumed. A host that does not serve chat has none. */
export async function listEndedChats(
	transport: Pick<ChatTransport, "listSessions">,
	workspaceId: string,
) {
	const rows = await transport
		.listSessions({ workspaceId, limit: LIST_LIMIT })
		.catch((error: unknown) => {
			if (isChatNotServed(error)) return [];
			throw error;
		});
	const running = new Set(
		rows.flatMap((row) =>
			row.live && row.harnessSessionId ? [row.harnessSessionId] : [],
		),
	);
	return rows
		.filter(
			(row) =>
				row.live === false &&
				row.harnessSessionId &&
				!running.has(row.harnessSessionId),
		)
		.slice(0, SHOWN_LIMIT);
}
