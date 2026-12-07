import { boolean, number, string } from "@superset/cli-framework";
import { terminalsWait } from "@superset/tools/operations/terminals/wait";
import { withUncappedWait } from "@superset/tools/operations/wait-timeout";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Block until a terminal's screen matches a pattern",
	options: {
		workspace: string().required().desc("Workspace ID"),
		host: string().desc(
			"Host the workspace lives on, or `cloud` (default: the cloud if your account has cloud workspaces, else this machine)",
		),
		local: boolean().desc("The workspace is on this machine"),
		terminal: string().required().desc("Terminal ID to watch"),
		match: string()
			.required()
			.desc("Regular expression to look for, e.g. 'listening on :\\d+'"),
		maxLines: number().int().desc("Only search this many rows from the bottom"),
		timeout: number().min(1).default(600).desc("Seconds before giving up"),
	},
	run: async ({ ctx, options, signal }) => {
		const tools = createCliToolContext(
			ctx,
			{
				host: options.host ?? undefined,
				local: options.local ?? undefined,
			},
			{ signal },
		);
		return runOperation(
			withUncappedWait(terminalsWait),
			{
				workspaceId: options.workspace,
				terminalId: options.terminal,
				match: options.match,
				maxLines: options.maxLines ?? undefined,
				timeoutSeconds: options.timeout,
			},
			tools,
		);
	},
});
