import { toLaunchResult } from "@superset/shared/agent-run-result";
import { TERMINAL_HANDOFF_MAX_CHARS } from "@superset/shared/session-handoff";
import { z } from "zod";
import { ToolError } from "../../errors";
import { resolveAgentSurface } from "../../lib/agent-surface";
import { buildHandoffPromptFromTerminal } from "../../lib/terminal-handoff";
import { defineOperation } from "../../operation";
import { hostIdInput } from "../shared-inputs";
import { launchModeInput, requireLaunchMode } from "./inputs";

export const agentsCreate = defineOperation({
	name: "agents_create",
	cli: ["agents", "create"],
	title: "Launch agent",
	description:
		"Launch an agent session in an existing workspace. It opens as a chat when the user's chat setting is on and the agent supports chat, else as a terminal. The result says which: `kind: chat` with the chat's `sessionId`, or `kind: terminal` with the terminal id as `sessionId`. For a chat, wait with agents_wait and read, follow up on or close it with sessions_read, sessions_send and sessions_close, all by `sessionId`. Omit hostId for a cloud workspace. Use it to start another agent in a workspace that exists; to create a workspace and launch in one step, pass `agents` to workspaces_create.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		hostId: hostIdInput,
		workspaceId: z.string().uuid().describe("Workspace to run the agent in."),
		agent: z
			.string()
			.min(1)
			.describe(
				"Agent preset id (e.g. `claude`, `codex`, `superset`) or HostAgentConfig instance UUID.",
			),
		prompt: z
			.string()
			.optional()
			.describe(
				"Prompt sent to the agent. Required unless resumeSessionId, forkSessionId or fromTerminal is set.",
			),
		resumeSessionId: z
			.string()
			.min(1)
			.optional()
			.describe(
				"The agent CLI's own session id to restore instead of starting fresh (e.g. `claude --resume <id>`), not a Paradev id. Fails for agents without an id-based resume.",
			),
		forkSessionId: z
			.string()
			.min(1)
			.optional()
			.describe(
				"The agent CLI's own session id to clone into a new session of the same agent.",
			),
		fromTerminal: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Terminal whose recent output seeds the new session, so another agent can continue the work. Builds the prompt itself.",
			),
		contextChars: z
			.number()
			.int()
			.min(1)
			.max(TERMINAL_HANDOFF_MAX_CHARS)
			.optional()
			.describe(
				`With fromTerminal, cap the handed-over context at 1-${TERMINAL_HANDOFF_MAX_CHARS} characters.`,
			),
		model: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Model for this launch. Supported values depend on the agent; omit to use its default.",
			),
		effort: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Reasoning effort for this launch. Supported values depend on the agent; omit to use its default.",
			),
		mode: launchModeInput,
		attachmentIds: z
			.array(z.string().uuid())
			.optional()
			.describe(
				"Host-scoped attachment UUIDs. The host resolves them to paths and gives them to the agent.",
			),
	}),
	async run(input, ctx) {
		assertLaunchRequest(input);

		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		const surface = await resolveAgentSurface(ctx.api);
		if (input.mode) {
			const opensTerminal = input.resumeSessionId || input.forkSessionId;
			await requireLaunchMode("host", input.mode, () =>
				host.agents.modes.query({
					agent: input.agent,
					surface: opensTerminal ? "terminal" : surface,
				}),
			);
		}
		const prompt = input.fromTerminal
			? await buildHandoffPromptFromTerminal(host, {
					workspaceId: input.workspaceId,
					terminalId: input.fromTerminal,
					...(input.contextChars ? { maxChars: input.contextChars } : {}),
				})
			: (input.prompt ?? "");

		const result = await host.agents.run.mutate({
			workspaceId: input.workspaceId,
			agent: input.agent,
			prompt,
			surface,
			resumeSessionId: input.resumeSessionId,
			forkSessionId: input.forkSessionId,
			model: input.model,
			effort: input.effort,
			mode: input.mode,
			attachmentIds: input.attachmentIds?.length
				? input.attachmentIds
				: undefined,
		});
		return toLaunchResult(result);
	},
	summary(output, input) {
		const session =
			output.kind === "chat"
				? `chat session ${output.sessionId}`
				: `terminal ${output.sessionId}`;
		return input.fromTerminal
			? `Handed ${input.fromTerminal} off to ${output.label} (${session})`
			: `Launched ${output.label} (${session}) in workspace ${input.workspaceId}`;
	},
});

/** Checks that need no host, so a caller can run them before uploading attachments. */
export function assertLaunchRequest(input: {
	prompt?: string;
	resumeSessionId?: string;
	forkSessionId?: string;
	fromTerminal?: string;
}): void {
	const operations = [
		input.resumeSessionId && "resume",
		input.forkSessionId && "fork",
		input.fromTerminal && "terminal handoff",
	].filter((name): name is string => Boolean(name));
	if (operations.length > 1) {
		throw new ToolError(
			"Choose one session operation",
			`Pass one of ${operations.join(", ")}, not several`,
		);
	}
	if (input.fromTerminal && input.prompt) {
		throw new ToolError(
			"A terminal handoff builds its own prompt",
			"Drop the prompt: the new session is seeded with the terminal's recent context",
		);
	}
	if (operations.length === 0 && !input.prompt) {
		throw new ToolError(
			"Missing prompt",
			"Pass a prompt, a session to resume or fork, or a terminal to hand off",
		);
	}
}
