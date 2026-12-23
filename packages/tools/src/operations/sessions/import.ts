import { z } from "zod";
import { defineOperation } from "../../operation";
import {
	callSessions,
	desktopTabNote,
	openSessionTab,
	workspaceSessionInput,
} from "./host-sessions";

export const sessionsImport = defineOperation({
	name: "sessions_import",
	cli: ["sessions", "import"],
	title: "Import chat session",
	description:
		"Adopt a session the agent started outside Paradev (e.g. a plain `claude` run) into a new Paradev chat session in a workspace, keeping its history. Pass the agent CLI's own session id. Returns the new chat `sessionId`. Omit hostId for a cloud workspace.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		...workspaceSessionInput,
		agent: z
			.string()
			.min(1)
			.describe(
				"Chat-capable agent preset id (e.g. `claude`, `codex`) or HostAgentConfig instance UUID.",
			),
		nativeSessionId: z
			.string()
			.min(1)
			.describe(
				"The agent CLI's own session id (e.g. the id `claude --resume` takes), not a Paradev id.",
			),
	}),
	async run(input, ctx) {
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		const result = await callSessions(() =>
			host.sessions.create.mutate({
				workspaceId: input.workspaceId,
				agent: input.agent,
				resumeSessionId: input.nativeSessionId,
			}),
		);
		const openedInDesktop = await openSessionTab(
			host,
			input.workspaceId,
			result.sessionId,
		);
		return { ...result, openedInDesktop };
	},
	summary(output, input) {
		return `Imported ${output.label} session ${input.nativeSessionId} as chat session ${output.sessionId} in workspace ${input.workspaceId}${desktopTabNote(output.openedInDesktop)}`;
	},
});
