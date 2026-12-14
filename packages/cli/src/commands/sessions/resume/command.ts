import { string } from "@superset/cli-framework";
import { sessionsResume } from "@superset/tools/operations/sessions/resume";
import { command } from "../../../lib/command";
import { sessionWorkspaceOptions } from "../../../lib/sessions";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Resume a stopped chat session in a workspace",
	options: {
		...sessionWorkspaceOptions,
		session: string().required().desc("Chat session ID to resume"),
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		return runOperation(
			sessionsResume,
			{ workspaceId: options.workspace, sessionId: options.session },
			tools,
		);
	},
});
