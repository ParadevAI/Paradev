import { boolean, string } from "@superset/cli-framework";
import { agentsRead } from "@superset/tools/operations/agents/read";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"Read an agent's own transcript, beyond the screen `terminals read` returns",
	options: {
		workspace: string().required().desc("Workspace ID"),
		host: string().desc(
			"Host the workspace lives on, or `cloud` (default: the cloud if your account has cloud workspaces, else this machine)",
		),
		local: boolean().desc("The workspace is on this machine"),
		terminal: string()
			.required()
			.desc(
				"Terminal ID the agent runs in (the sessionId `agents create` returned)",
			),
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		return runOperation(
			agentsRead,
			{ workspaceId: options.workspace, terminalId: options.terminal },
			tools,
		);
	},
});
