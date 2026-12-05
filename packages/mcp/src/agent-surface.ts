import { z } from "zod";
import type { McpContext } from "./auth";
import { createMcpCaller } from "./caller";

export const agentSurfaceInput = z
	.enum(["chat", "terminal"])
	.optional()
	.describe(
		"Open the agent as a `chat` or a `terminal`. Omit to follow the user's chat setting, as the desktop app does; with `model` or `effort` it defaults to `terminal`, where the host checks them. The host opens a terminal for an agent it cannot chat with. A chat still returns a terminal id as `sessionId`, which terminals_send and terminals_read accept, plus `chatSessionId`.",
	);

export type AgentSurface = NonNullable<z.infer<typeof agentSurfaceInput>>;

/** A chat launch skips the host's model and effort checks, so a pinned one stays in a terminal. */
export async function resolveAgentSurface(
	ctx: McpContext,
	launch: { surface?: AgentSurface; model?: string; effort?: string },
): Promise<AgentSurface> {
	if (launch.surface) return launch.surface;
	if (launch.model || launch.effort) return "terminal";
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
