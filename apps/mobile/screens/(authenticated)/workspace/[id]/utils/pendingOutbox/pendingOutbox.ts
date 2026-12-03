import type { OutboxEntry } from "@superset/chat/core";
import type { UserContent } from "@superset/chat/protocol";

export function pendingOutbox(
	pending: readonly UserContent[][],
): OutboxEntry[] {
	return pending.map((content, index) => ({
		commandId: `pending-prompt-${index}`,
		clientId: `pending-prompt-${index}`,
		content,
		state: "queued",
		attempts: 0,
		lastError: null,
	}));
}
