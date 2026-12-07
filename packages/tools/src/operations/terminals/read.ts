import { z } from "zod";
import { readChatTerminal } from "../../lib/chat-terminal";
import { defineOperation } from "../../operation";
import { hostIdInput } from "../shared-inputs";
import { terminalIdInput, terminalWorkspaceInput } from "./inputs";

function trpcErrorCode(error: unknown): string | undefined {
	if (typeof error !== "object" || error === null || !("data" in error)) {
		return undefined;
	}
	const { data } = error as { data?: { code?: unknown } | null };
	return typeof data?.code === "string" ? data.code : undefined;
}

export const terminalsRead = defineOperation({
	name: "terminals_read",
	cli: ["terminals", "read"],
	title: "Read terminal",
	description:
		"Read a terminal's current screen back as plain text — for a claude/codex agent this is the agent's rendered output, so use it to see the reply after terminals_send. Returns what is on screen now (plus recent scrollback), not a full transcript; agents_read returns the agent's own transcript. For an agent launched as a chat, returns its recent messages and `chatSessionId`.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		hostId: hostIdInput,
		workspaceId: terminalWorkspaceInput,
		terminalId: terminalIdInput,
		maxLines: z
			.number()
			.int()
			.positive()
			.optional()
			.describe(
				"Cap returned rows from the bottom. Omit for the full snapshot.",
			),
	}),
	async run(input, ctx) {
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		const ref = {
			terminalId: input.terminalId,
			workspaceId: input.workspaceId,
		};
		return host.terminal.snapshot
			.query({ ...ref, maxLines: input.maxLines })
			.catch(async (error: unknown) => {
				const code = trpcErrorCode(error);
				if (code !== undefined && code !== "NOT_FOUND") throw error;
				const chat = await readChatTerminal(host, ref, input.maxLines).catch(
					() => null,
				);
				if (!chat) throw error;
				return chat;
			});
	},
	summary: (output) => output.text,
});
