import { z } from "zod";

export const agentWorkspaceInput = z
	.string()
	.uuid()
	.describe("Workspace UUID the agent runs in.");

export const agentTerminalInput = z
	.string()
	.min(1)
	.describe(
		"Terminal id the agent runs in: the `sessionId` agents_create returned for a terminal, or its `terminalId` for a chat.",
	);
