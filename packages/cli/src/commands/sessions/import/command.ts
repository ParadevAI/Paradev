import { string } from "@superset/cli-framework";
import { sessionsImport } from "@superset/tools/operations/sessions/import";
import { command } from "../../../lib/command";
import { sessionWorkspaceOptions } from "../../../lib/sessions";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"Adopt a session the agent started outside Paradev into a new chat session",
	options: {
		...sessionWorkspaceOptions,
		agent: string()
			.required()
			.desc(
				"Chat-capable agent preset id (e.g. `claude`, `codex`) or HostAgentConfig instance UUID",
			),
		nativeSession: string()
			.required()
			.desc("The agent's own session ID (e.g. from `claude --resume`)"),
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		return runOperation(
			sessionsImport,
			{
				workspaceId: options.workspace,
				agent: options.agent,
				nativeSessionId: options.nativeSession,
			},
			tools,
		);
	},
});
