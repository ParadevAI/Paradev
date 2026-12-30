import type { SessionSnapshot } from "@superset/chat/core";
import type { ToolCall } from "@superset/chat/protocol";

/** The turn's finished tool calls. A higher count means the files can have changed. */
export function settledToolCalls(
	items: SessionSnapshot["items"],
	turnId: string | null,
): number {
	if (turnId === null) return 0;
	let settled = 0;
	for (const stored of items.values()) {
		if (stored.turnId !== turnId || stored.item.kind !== "tool_call") continue;
		if ((stored.item as ToolCall).status !== "running") settled += 1;
	}
	return settled;
}
