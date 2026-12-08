import { z } from "zod";
import { ToolError } from "../../errors";
import { readChatTerminal } from "../../lib/chat-terminal";
import { defineOperation } from "../../operation";
import { hostIdInput } from "../shared-inputs";
import { agentTerminalInput, agentWorkspaceInput } from "./inputs";

export const agentsRead = defineOperation({
	name: "agents_read",
	cli: ["agents", "read"],
	title: "Read agent transcript",
	description:
		"Read an agent's own transcript (the harness's record of the conversation), beyond the screen terminals_read returns. Use it to see the whole of an agent's work after it settles. For an agent launched as a chat, returns its recent messages and `chatSessionId`. Fails when the agent keeps no transcript Paradev can read or the terminal is not an agent's; then use terminals_read.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		hostId: hostIdInput,
		workspaceId: agentWorkspaceInput,
		terminalId: agentTerminalInput,
	}),
	async run(input, ctx) {
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		const ref = {
			workspaceId: input.workspaceId,
			terminalId: input.terminalId,
		};
		const transcript =
			(await host.terminalAgents.transcript.query(ref)) ??
			(await readChatTerminal(host, ref));
		if (!transcript) {
			throw new ToolError(
				"No transcript for that terminal",
				"Its agent either keeps none where Paradev can read it, or the terminal is not an agent's",
			);
		}
		return transcript;
	},
	summary: (output) => output.text,
});
