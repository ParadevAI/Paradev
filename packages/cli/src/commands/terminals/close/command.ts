import { boolean, string } from "@superset/cli-framework";
import { terminalsClose } from "@superset/tools/operations/terminals/close";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Close (dispose) a terminal running in a workspace",
	options: {
		workspace: string().required().desc("Workspace ID"),
		host: string().desc(
			"Host the workspace lives on, or `cloud` (default: the cloud if your account has cloud workspaces, else this machine)",
		),
		local: boolean().desc("The workspace is on this machine"),
		terminal: string().required().desc("Terminal ID to close"),
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		return runOperation(
			terminalsClose,
			{ workspaceId: options.workspace, terminalId: options.terminal },
			tools,
		);
	},
});
