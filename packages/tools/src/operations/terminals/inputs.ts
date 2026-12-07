import { z } from "zod";

export const terminalWorkspaceInput = z
	.string()
	.uuid()
	.describe("Workspace UUID the terminal runs in.");

export const terminalIdInput = z
	.string()
	.min(1)
	.describe(
		"Terminal id: the `sessionId` agents_create returned for a terminal, its `terminalId` for a chat, or `terminalId` from terminals_create.",
	);
