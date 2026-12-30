import { mcpServerOf, type SessionSnapshot } from "@superset/chat/core";
import type { ToolCall } from "@superset/chat/protocol";
import { codexAppTool } from "../../utils/pluginForMcpServer";

export function hasSuccessfulRetry(
	failure: ToolCall,
	successfulStart: number | undefined,
) {
	return (
		successfulStart !== undefined &&
		successfulStart > failure.startedAtMs &&
		successfulStart >= (failure.completedAtMs ?? failure.startedAtMs)
	);
}

export function appSuccesses(items: SessionSnapshot["items"]) {
	const latest = new Map<string, number>();
	for (const { item } of items.values()) {
		if (item.kind !== "tool_call") continue;
		const call = item as ToolCall;
		if (call.status !== "completed") continue;
		const server = mcpServerOf(call);
		const app = server && codexAppTool(server)?.app;
		if (!app) continue;
		latest.set(app, Math.max(latest.get(app) ?? 0, call.startedAtMs));
	}
	return latest;
}
