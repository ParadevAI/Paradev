import type { OutboxEntry, StoredItem } from "@superset/chat/core";
import type { UserContent } from "@superset/chat/protocol";
import { hasUserMessage } from "../hasUserMessage";

export function heldOutboxEntries(
	queued: readonly UserContent[][],
	sent: {
		launched: UserContent[] | undefined;
		items: ReadonlyMap<string, StoredItem>;
	},
	queuedIds: readonly string[] = [],
): OutboxEntry[] {
	const launch =
		sent.launched && !hasUserMessage(sent.items) ? [sent.launched] : [];
	const ids = [...launch.map(() => undefined), ...queuedIds];
	return [...launch, ...queued].map((content, index) => ({
		commandId: `held-${index}`,
		clientId: ids[index] ?? `held-${index}`,
		content,
		state: "queued",
		attempts: 0,
		lastError: null,
	}));
}
