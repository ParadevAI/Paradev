import { boolean, number, string } from "@superset/cli-framework";
import { TERMINAL_HANDOFF_MAX_CHARS } from "@superset/shared/session-handoff";
import {
	agentsCreate,
	assertLaunchRequest,
} from "@superset/tools/operations/agents/create";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { uploadAttachments } from "../../../lib/upload-attachments";

export default command({
	description: "Create an agent session in an existing workspace",
	options: {
		workspace: string().required().desc("Workspace ID"),
		host: string().desc(
			"Host the workspace lives on, or `cloud` (default: the cloud if your account has cloud workspaces, else this machine)",
		),
		local: boolean().desc("The workspace is on this machine"),
		agent: string()
			.required()
			.desc(
				"Agent preset id (e.g. `claude`), HostAgentConfig instance UUID, or `superset` for a Paradev session",
			),
		prompt: string().desc(
			"Prompt sent to the agent (required unless resuming, forking, or handing off a session)",
		),
		resumeSession: string().desc(
			"Session id of a previous run of this agent to restore instead of starting fresh",
		),
		forkSession: string().desc(
			"Session id of a previous run to clone into a new provider session",
		),
		fromTerminal: string().desc(
			"Terminal ID whose recent context seeds the new session, so another agent can pick the work up",
		),
		contextChars: number()
			.int()
			.min(1)
			.max(TERMINAL_HANDOFF_MAX_CHARS)
			.desc(
				`Cap the handed-over context, 1-${TERMINAL_HANDOFF_MAX_CHARS} characters (default ${TERMINAL_HANDOFF_MAX_CHARS}, roughly 9-12k tokens)`,
			),
		model: string().desc(
			"Model for this launch (agent-specific; omit to use the agent default)",
		),
		effort: string().desc(
			"Reasoning effort for this launch (agent-specific; omit to use the agent default)",
		),
		mode: string().desc(
			"Permission mode the chat starts in, by the agent's own mode id (see: paradev agents list; omit to use the agent default). Fails when the agent opens as a terminal that takes no mode",
		),
		attachmentId: string()
			.variadic()
			.desc("Pre-uploaded attachment UUID; pass --attachment-id repeatedly"),
		attachment: string()
			.variadic()
			.desc(
				"Local file path to upload as an attachment to the host. Repeatable",
			),
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		if (options.attachment) {
			assertLaunchRequest({
				prompt: options.prompt ?? undefined,
				resumeSessionId: options.resumeSession ?? undefined,
				forkSessionId: options.forkSession ?? undefined,
				fromTerminal: options.fromTerminal ?? undefined,
			});
		}
		const uploadedIds = options.attachment
			? await uploadAttachments({
					target: (await tools.workspaceTarget(options.workspace)).target,
					api: ctx.api,
					paths: options.attachment,
				})
			: [];
		return runOperation(
			agentsCreate,
			{
				workspaceId: options.workspace,
				agent: options.agent,
				prompt: options.prompt ?? undefined,
				resumeSessionId: options.resumeSession ?? undefined,
				forkSessionId: options.forkSession ?? undefined,
				fromTerminal: options.fromTerminal ?? undefined,
				contextChars: options.contextChars ?? undefined,
				model: options.model ?? undefined,
				effort: options.effort ?? undefined,
				mode: options.mode ?? undefined,
				attachmentIds: [...(options.attachmentId ?? []), ...uploadedIds],
			},
			tools,
		);
	},
});
