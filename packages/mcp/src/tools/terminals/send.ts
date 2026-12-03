import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { defineTool } from "../../define-tool";
import {
	workspaceLocationInput,
	workspaceServiceCall,
} from "../../workspace-service-target";

export function register(server: McpServer): void {
	defineTool(server, {
		name: "terminals_send",
		title: "Send to terminal",
		annotations: {
			readOnlyHint: false,
			destructiveHint: false,
			openWorldHint: true,
		},
		description:
			"Send text to a terminal that is already running in a workspace, e.g. a follow-up prompt to a claude/codex agent. Targets the terminal by id (the value agents_create returned as `sessionId`, or terminals_create returned as `terminalId`). agents_create starts a new agent; this tool sends text to one that is running. Multi-line text is delivered as a single paste, not separate submits.",
		inputSchema: {
			...workspaceLocationInput,
			workspaceId: z
				.string()
				.uuid()
				.describe("Workspace UUID the terminal runs in."),
			terminalId: z
				.string()
				.describe(
					"Terminal id (the `sessionId` agents_create returned, or `terminalId` from terminals_create).",
				),
			text: z.string().min(1).describe("Text to write into the terminal."),
			submit: z
				.boolean()
				.optional()
				.describe("Press Enter after the text. Default true."),
		},
		handler: async (input, ctx) => {
			return workspaceServiceCall<{ terminalId: string; submitted: boolean }>(
				input,
				ctx,
				"terminal.send",
				"mutation",
				{
					terminalId: input.terminalId,
					workspaceId: input.workspaceId,
					text: input.text,
					submit: input.submit ?? true,
				},
			);
		},
	});
}
