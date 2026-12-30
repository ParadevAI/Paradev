import { visibleLine } from "@superset/shared/chat-session-text";
import { z } from "zod";
import { defineOperation } from "../../operation";
import { callModes } from "../agents/inputs";
import { sessionIdInput, workspaceSessionInput } from "./host-sessions";

export const sessionsSetMode = defineOperation({
	name: "sessions_set_mode",
	cli: ["sessions", "set-mode"],
	title: "Set chat session mode",
	description:
		"Change the permission mode of a running chat session, so its next tool calls follow the new mode. A request that already waits (`awaiting_input`) usually stays open and must still be answered with sessions_respond. Returns `modeId`, the current mode, and `modes`, the ones this chat offers (id, label, and a description when the agent has one). Without `mode` it changes nothing and only reports them. An unknown mode fails with the valid ids. A stopped chat must be resumed first. Omit hostId for a cloud workspace.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		idempotentHint: true,
		openWorldHint: true,
	},
	input: z.object({
		...workspaceSessionInput,
		sessionId: sessionIdInput,
		mode: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Id of the mode to change to. Omit to only read the current mode and the modes on offer.",
			),
	}),
	async run(input, ctx) {
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		const { workspaceId, sessionId, mode } = input;
		if (mode) {
			await callModes("host", () =>
				host.sessions.setMode.mutate({ workspaceId, sessionId, mode }),
			);
		}
		return callModes("host", () =>
			host.agents.sessionModes.query({ workspaceId, sessionId }),
		);
	},
	summary(output, input) {
		const current = visibleLine(output.modeId ?? "not reported");
		if (input.mode) return `Session ${output.sessionId} is in mode ${current}`;
		const offered =
			visibleLine(output.modes.map((mode) => mode.id).join(", ")) || "none";
		return `Session ${output.sessionId} is in mode ${current}. Modes on offer: ${offered}`;
	},
});
