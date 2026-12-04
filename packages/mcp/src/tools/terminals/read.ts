import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
	type ChatSessionEnvelope,
	chatSessionLines,
} from "@superset/shared/chat-session-text";
import { z } from "zod";
import type { McpContext } from "../../auth";
import { defineTool } from "../../define-tool";
import {
	workspaceLocationInput,
	workspaceServiceCall,
} from "../../workspace-service-target";

const CHAT_READ_EVENTS = 200;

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
					"Terminal id (the `sessionId` agents_create returned, or `terminalId` from terminals_create).",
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
		handler: async (input, ctx) => {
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
				const chat = await readChatTerminal(input, ctx);
				if (!chat) throw error;
				return chat;
			}
		},
	});
}

/** A chat agent has a terminal id but no screen; its journal stands in. */
async function readChatTerminal(
	input: {
		hostId?: string;
		workspaceId: string;
		terminalId: string;
		maxLines?: number;
	},
	ctx: McpContext,
): Promise<{ terminalId: string; chatSessionId: string; text: string } | null> {
	const bindings = await workspaceServiceCall<
		Array<{ terminalId: string; chatSessionId?: string }>
	>(input, ctx, "terminalAgents.listByWorkspace", "query", {
		workspaceId: input.workspaceId,
	}).catch(() => []);
	const chatSessionId = bindings.find(
		(binding) => binding.terminalId === input.terminalId,
	)?.chatSessionId;
	if (!chatSessionId) return null;

	const page = await workspaceServiceCall<
		{ ok: true; envelopes: ChatSessionEnvelope[] } | { ok: false }
	>(input, ctx, "sessions.read", "query", {
		workspaceId: input.workspaceId,
		sessionId: chatSessionId,
		limit: CHAT_READ_EVENTS,
	});
	const lines = page.ok ? chatSessionLines(page.envelopes) : [];
	return {
		terminalId: input.terminalId,
		chatSessionId,
		text: (input.maxLines ? lines.slice(-input.maxLines) : lines).join("\n"),
	};
}
