import { string } from "@superset/cli-framework";
import { sessionsClose } from "@superset/tools/operations/sessions/close";
import { command } from "../../../lib/command";
import { sessionWorkspaceOptions } from "../../../lib/sessions";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Close (stop) a running chat session",
	options: {
		...sessionWorkspaceOptions,
		session: string().required().desc("Chat session ID to close"),
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		return runOperation(
			sessionsClose,
			{ workspaceId: options.workspace, sessionId: options.session },
			tools,
		);
	},
});
