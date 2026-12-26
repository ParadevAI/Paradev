import { CLIError, string } from "@superset/cli-framework";
import { sessionsSend } from "@superset/tools/operations/sessions/send";
import { command } from "../../../lib/command";
import { sessionWorkspaceOptions } from "../../../lib/sessions";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"Send a follow-up prompt to a chat session, resuming it first if it is stopped",
	options: {
		...sessionWorkspaceOptions,
		session: string().required().desc("Chat session ID"),
		prompt: string().required().desc("Prompt to send to the chat session"),
		mode: string()
			.enum("queue", "steer")
			.desc(
				"When the agent is mid-turn: queue (default) waits for the turn to end, steer delivers the prompt now",
			),
	},
	run: async ({ ctx, options }) => {
		if (!options.prompt.trim()) {
			throw new CLIError(
				"Missing --prompt",
				"Pass a non-empty --prompt to send to the chat session",
			);
		}
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		return runOperation(
			sessionsSend,
			{
				workspaceId: options.workspace,
				sessionId: options.session,
				prompt: options.prompt,
				mode: options.mode ?? undefined,
			},
			tools,
		);
	},
});
