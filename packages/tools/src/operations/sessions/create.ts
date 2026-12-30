import { z } from "zod";
import { defineOperation } from "../../operation";
import { refuseUnknownMode } from "../agents/inputs";
import {
	callSessions,
	desktopTabNote,
	openSessionTab,
	workspaceSessionInput,
} from "./host-sessions";

export const sessionsCreate = defineOperation({
	name: "sessions_create",
	cli: ["sessions", "create"],
	title: "Create chat session",
	description:
		"Start a chat agent session in an existing workspace, always as a chat (unlike agents_create, which picks chat or terminal from the user's setting). Returns the chat `sessionId`, its `terminalId`, and `openedInDesktop` when `openInDesktop` was set and a tab opened. Follow up with sessions_send, read its transcript with sessions_read, stop it with sessions_close. Omit hostId for a cloud workspace.",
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
		prompt: z
			.string()
			.optional()
			.describe("Initial prompt. Omit to open an idle chat."),
		model: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Model for this launch (agent-specific; omit for the default).",
			),
		effort: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Reasoning effort for this launch (agent-specific; omit for the default).",
			),
		mode: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Permission mode the chat starts in, by the agent's own mode id (omit for the default). agents_list shows each agent's modes; an unknown one fails with the valid ids.",
			),
		attachmentIds: z
			.array(z.string().uuid())
			.optional()
			.describe(
				"Host-scoped attachment UUIDs. The host resolves them to paths and gives them to the agent.",
			),
		openInDesktop: z
			.boolean()
			.optional()
			.describe(
				"Also open the session in a tab of the user's desktop app, when it has the workspace open. Default false.",
			),
	}),
	async run(input, ctx) {
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		const { agent, mode } = input;
		if (mode) {
			await refuseUnknownMode(mode, () =>
				host.agents.modes.query({ agent, surface: "chat" }),
			);
		}
		const result = await callSessions(() =>
			host.sessions.create.mutate({
				workspaceId: input.workspaceId,
				agent: input.agent,
				prompt: input.prompt,
				model: input.model,
				effort: input.effort,
				mode: input.mode,
				attachmentIds: input.attachmentIds?.length
					? input.attachmentIds
					: undefined,
			}),
		);
		const openedInDesktop = input.openInDesktop
			? await openSessionTab(host, input.workspaceId, result.sessionId)
			: false;
		return { ...result, openedInDesktop };
	},
	summary(output, input) {
		return `Started ${output.label} chat session ${output.sessionId} in workspace ${input.workspaceId}${desktopTabNote(output.openedInDesktop)}`;
	},
});
