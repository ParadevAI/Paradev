import type { McpContext } from "./auth";
import { createMcpCaller } from "./caller";

export type AgentSurface = "chat" | "terminal";

export async function resolveAgentSurface(
	ctx: McpContext,
): Promise<AgentSurface> {
	try {
		const settings = await createMcpCaller(ctx).userSettings.get();
		return settings.experimentalChat ? "chat" : "terminal";
	} catch (error) {
		console.warn(
			"[mcp] could not read the chat setting; launching a terminal:",
			error instanceof Error ? error.message : String(error),
		);
		return "terminal";
	}
}
