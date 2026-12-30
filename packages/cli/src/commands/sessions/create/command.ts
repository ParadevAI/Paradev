import { string } from "@superset/cli-framework";
import { sessionsCreate } from "@superset/tools/operations/sessions/create";
import { command } from "../../../lib/command";
import { sessionWorkspaceOptions } from "../../../lib/sessions";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { uploadAttachments } from "../../../lib/upload-attachments";

export default command({
	description: "Create a chat agent session in an existing workspace",
	options: {
		...sessionWorkspaceOptions,
		agent: string()
			.required()
			.desc(
				"Chat-capable agent preset id (e.g. `claude`, `codex`) or HostAgentConfig instance UUID",
			),
		prompt: string().desc("Initial prompt sent to the chat session"),
		model: string().desc(
			"Model for this launch (agent-specific; omit to use the agent default)",
		),
		mode: string().desc(
			"Permission mode the chat starts in, by the agent's own mode id (see: paradev agents list; omit to use the agent default)",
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
		const uploadedIds = options.attachment
			? await uploadAttachments({
					target: (await tools.workspaceTarget(options.workspace)).target,
					api: ctx.api,
					paths: options.attachment,
				})
			: [];
		return runOperation(
			sessionsCreate,
			{
				workspaceId: options.workspace,
				agent: options.agent,
				prompt: options.prompt ?? undefined,
				model: options.model ?? undefined,
				mode: options.mode ?? undefined,
				attachmentIds: [...(options.attachmentId ?? []), ...uploadedIds],
				openInDesktop: true,
			},
			tools,
		);
	},
});
