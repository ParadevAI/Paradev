import type { OutboxEntry } from "@superset/chat/core";
import type { UserContent } from "@superset/chat/protocol";

export function pendingOutbox(
	pending: readonly UserContent[][],
	clientIds: readonly string[] = [],
): OutboxEntry[] {
	return pending.map((content, index) => ({
		commandId: `pending-prompt-${index}`,
		clientId: clientIds[index] ?? `pending-prompt-${index}`,
		content,
		state: "queued",
		attempts: 0,
		lastError: null,
	}));
}
