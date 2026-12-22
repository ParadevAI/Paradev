import { z } from "zod";

export const terminalWorkspaceInput = z
	.string()
	.uuid()
	.describe("Workspace UUID the terminal runs in.");

export const terminalIdInput = z
	.string()
	.min(1)
	.describe(
		"Terminal id: the `sessionId` agents_create returned for a terminal, or `terminalId` from terminals_create. A chat has no terminal to target: use sessions_read and sessions_send with its `sessionId`.",
	);
