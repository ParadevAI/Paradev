import { boolean, number, string } from "@superset/cli-framework";
import { terminalsRead } from "@superset/tools/operations/terminals/read";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"Read a terminal's current screen back as text; for a chat agent, its recent messages",
	options: {
		workspace: string().required().desc("Workspace ID"),
		host: string().desc(
			"Host the workspace lives on, or `cloud` (default: the cloud if your account has cloud workspaces, else this machine)",
		),
		local: boolean().desc("The workspace is on this machine"),
		terminal: string().required().desc("Terminal ID to read"),
		maxLines: number().int().min(1).desc("Cap returned rows from the bottom"),
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		return runOperation(
			terminalsRead,
			{
				workspaceId: options.workspace,
				terminalId: options.terminal,
				maxLines: options.maxLines ?? undefined,
			},
			tools,
		);
	},
});
