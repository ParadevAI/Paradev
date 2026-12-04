import { z } from "zod";
import type { McpContext } from "./auth";
import { createMcpCaller } from "./caller";

export const agentSurfaceInput = z
	.enum(["chat", "terminal"])
	.optional()
	.describe(
		"Open the agent as a `chat` or a `terminal`. Omit to follow the user's chat setting, as the desktop app does. The host opens a terminal for an agent it cannot chat with. A chat still returns a terminal id as `sessionId`, which terminals_send and terminals_read accept, plus `chatSessionId`.",
	);

export type AgentSurface = NonNullable<z.infer<typeof agentSurfaceInput>>;

export async function resolveAgentSurface(
	ctx: McpContext,
	requested: AgentSurface | undefined,
): Promise<AgentSurface> {
	if (requested) return requested;
	try {
		const settings = await createMcpCaller(ctx).userSettings.get();
		return settings.experimentalChat ? "chat" : "terminal";
	} catch {
		return "terminal";
	}
}
