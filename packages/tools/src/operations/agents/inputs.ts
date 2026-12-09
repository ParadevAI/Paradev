import { z } from "zod";

export const agentWorkspaceInput = z
	.string()
	.uuid()
	.describe("Workspace UUID the agent runs in.");

export const agentTerminalInput = z
	.string()
	.min(1)
	.describe(
		"Terminal id the agent runs in: the `sessionId` agents_create returned for a terminal. For a chat, use agents_wait with `sessionId`, or sessions_read.",
	);
