import { string } from "@superset/cli-framework";
import { sessionsSetMode } from "@superset/tools/operations/sessions/set-mode";
import { command } from "../../../lib/command";
import { sessionWorkspaceOptions } from "../../../lib/sessions";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"Change the permission mode of a running chat session, or show its modes",
	options: {
		...sessionWorkspaceOptions,
		session: string().required().desc("Chat session ID"),
		mode: string().desc(
			"Mode ID to change to. Omit to show the current mode and the ones this chat offers",
		),
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		return runOperation(
			sessionsSetMode,
			{
				workspaceId: options.workspace,
				sessionId: options.session,
				mode: options.mode ?? undefined,
			},
			tools,
		);
	},
});
