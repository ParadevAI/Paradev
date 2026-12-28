import { mcpServerOf, type SessionSnapshot } from "@superset/chat/core";
import type { ToolCall } from "@superset/chat/protocol";
import { codexAppTool } from "../../utils/pluginForMcpServer";

export function appCallTime(call: ToolCall) {
	return Math.max(call.startedAtMs, call.completedAtMs ?? call.startedAtMs);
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
		const at = appCallTime(call);
		latest.set(app, Math.max(latest.get(app) ?? 0, at));
	}
	return latest;
}
