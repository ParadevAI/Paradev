import { boolean, CLIError, number, string } from "@superset/cli-framework";
import { TERMINAL_HANDOFF_MAX_CHARS } from "@superset/shared/session-handoff";
import {
	AGENT_SURFACES,
	resolveAgentSurface,
} from "../../../lib/agent-surface";
import { command } from "../../../lib/command";
import { resolveWorkspaceTarget } from "../../../lib/host-workspaces";
import { buildHandoffPromptFromTerminal } from "../../../lib/terminal-handoff";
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
		surface: string()
			.enum(...AGENT_SURFACES)
			.desc(
				"`chat` or `terminal` (default: chat when your chat setting is on, terminal with --model or --effort). The host opens a terminal for an agent it cannot chat with, and for --resume-session or --fork-session",
			),
		model: string().desc(
			"Model for this launch (agent-specific; omit to use the agent default)",
		),
		effort: string().desc(
			"Reasoning effort for this launch (agent-specific; omit to use the agent default)",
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
		const organizationId = ctx.config.organizationId;
		if (!organizationId) {
			throw new CLIError("No active organization", "Run: paradev auth login");
		}

		const sessionOperations = [
			options.resumeSession && "--resume-session",
			options.forkSession && "--fork-session",
			options.fromTerminal && "--from-terminal",
		].filter((flag): flag is string => Boolean(flag));
		if (sessionOperations.length > 1) {
			throw new CLIError(
				"Choose one session operation",
				`Pass one of ${sessionOperations.join(", ")}, not several`,
			);
		}

		if (options.fromTerminal && options.prompt) {
			throw new CLIError(
				"--from-terminal builds its own prompt",
				"Drop --prompt: the new session is seeded with the terminal's recent context",
			);
		}

		if (
			!options.prompt &&
			!options.resumeSession &&
			!options.forkSession &&
			!options.fromTerminal
		) {
			throw new CLIError(
				"Missing --prompt",
				"Pass --prompt, --resume-session, --fork-session, or --from-terminal",
			);
		}

		const { target } = await resolveWorkspaceTarget(
			{
				organizationId,
				userJwt: ctx.bearer,
				api: ctx.api,
				host: options.host ?? undefined,
				local: options.local ?? undefined,
			},
			options.workspace,
		);

		const prompt = options.fromTerminal
			? await buildHandoffPromptFromTerminal(target.client, {
					workspaceId: options.workspace,
					terminalId: options.fromTerminal,
					...(options.contextChars ? { maxChars: options.contextChars } : {}),
				})
			: (options.prompt ?? "");

		const uploadedIds = options.attachment
			? await uploadAttachments({
					target,
					api: ctx.api,
					paths: options.attachment,
				})
			: [];
		const attachmentIds = [...(options.attachmentId ?? []), ...uploadedIds];

		const surface = await resolveAgentSurface(ctx.api, options);
		const result = await target.client.agents.run.mutate({
			workspaceId: options.workspace,
			agent: options.agent,
			prompt,
			surface,
			resumeSessionId: options.resumeSession,
			forkSessionId: options.forkSession,
			model: options.model,
			effort: options.effort,
			attachmentIds: attachmentIds.length > 0 ? attachmentIds : undefined,
		});

		const session = result.chatSessionId
			? `chat ${result.chatSessionId}, terminal ${result.sessionId}`
			: `terminal ${result.sessionId}`;
		return {
			data: result,
			message: options.fromTerminal
				? `Handed ${options.fromTerminal} off to ${result.label} with ${prompt.length} characters of context (${session})`
				: `Launched ${result.label} (${session}) in workspace ${options.workspace}`,
		};
	},
});
