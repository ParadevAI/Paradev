import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
	type ChatSessionEnvelope,
	readChatTerminalText,
} from "@superset/shared/chat-session-text";
import { z } from "zod";
import type { McpContext } from "../../auth";
import { defineTool } from "../../define-tool";
import { HostServiceUnreachableError } from "../../host-service-client";
import {
	workspaceLocationInput,
	workspaceServiceCall,
} from "../../workspace-service-target";

export function register(server: McpServer): void {
	defineTool(server, {
		name: "terminals_read",
		title: "Read terminal",
		annotations: {
			readOnlyHint: true,
			destructiveHint: false,
			openWorldHint: false,
		},
		description:
			"Read a terminal's current screen back as plain text — for a claude/codex agent this is the agent's rendered output, so use it to see the reply after terminals_send. Returns what is on screen now (plus recent scrollback), not a full transcript. For an agent launched as a chat, returns its recent messages and `chatSessionId`.",
		inputSchema: {
			...workspaceLocationInput,
			workspaceId: z
				.string()
				.uuid()
				.describe("Workspace UUID the terminal runs in."),
			terminalId: z
				.string()
				.describe(
					"Terminal id: the `sessionId` agents_create returned for a terminal, its `terminalId` for a chat, or `terminalId` from terminals_create.",
				),
			maxLines: z
				.number()
				.int()
				.positive()
				.optional()
				.describe(
					"Cap returned rows from the bottom. Omit for the full snapshot.",
				),
		},
		handler: readTerminal,
	});
}

type ReadTerminalInput = {
	hostId?: string;
	workspaceId: string;
	terminalId: string;
	maxLines?: number;
};

export async function readTerminal(input: ReadTerminalInput, ctx: McpContext) {
	try {
		return await workspaceServiceCall<{
			terminalId: string;
			cols: number;
			rows: number;
			text: string;
		}>(input, ctx, "terminal.snapshot", "query", {
			terminalId: input.terminalId,
			workspaceId: input.workspaceId,
			maxLines: input.maxLines,
		});
	} catch (error) {
		if (error instanceof HostServiceUnreachableError) throw error;
		const chat = await readChatTerminal(input, ctx);
		if (!chat) throw error;
		return chat;
	}
}

function readChatTerminal(input: ReadTerminalInput, ctx: McpContext) {
	return readChatTerminalText({
		terminalId: input.terminalId,
		maxLines: input.maxLines,
		listBindings: () =>
			workspaceServiceCall<
				Array<{ terminalId: string; chatSessionId?: string }>
			>(input, ctx, "terminalAgents.listByWorkspace", "query", {
				workspaceId: input.workspaceId,
			}),
		readSession: (sessionId, limit) =>
			workspaceServiceCall<
				| { ok: true; envelopes: ChatSessionEnvelope[] }
				| { ok: false; reset: string }
			>(input, ctx, "sessions.read", "query", {
				workspaceId: input.workspaceId,
				sessionId,
				limit,
			}),
	});
}
