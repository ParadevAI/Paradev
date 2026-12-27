import { z } from "zod";
import { defineOperation } from "../../operation";
import { hostIdInput } from "../shared-inputs";
import { terminalIdInput, terminalWorkspaceInput } from "./inputs";

export const terminalsClose = defineOperation({
	name: "terminals_close",
	cli: ["terminals", "close"],
	title: "Close terminal",
	description:
		"Close (dispose) a terminal by id — kills the PTY and the agent running in it. Use to shut down an agent session you started; targets the terminal by id (the value agents_create returned as `sessionId` for a terminal). It does not end a chat.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: false,
	},
	input: z.object({
		hostId: hostIdInput,
		workspaceId: terminalWorkspaceInput,
		terminalId: terminalIdInput,
	}),
	async run(input, ctx) {
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		return host.terminal.killSession.mutate({
			terminalId: input.terminalId,
			workspaceId: input.workspaceId,
			closePanes: true,
		});
	},
	summary: (_output, input) => `Closed terminal ${input.terminalId}`,
});
