import { boolean, number, string } from "@superset/cli-framework";
import { AGENT_WAIT_TARGETS } from "@superset/tools";
import { terminalsSend } from "@superset/tools/operations/terminals/send";
import { withUncappedWait } from "@superset/tools/operations/wait-timeout";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"Send a follow-up message or raw key presses to a terminal already running in a workspace",
	options: {
		workspace: string().required().desc("Workspace ID"),
		host: string().desc(
			"Host the workspace lives on, or `cloud` (default: the cloud if your account has cloud workspaces, else this machine)",
		),
		local: boolean().desc("The workspace is on this machine"),
		terminal: string()
			.required()
			.desc("Terminal ID (the sessionId `agents create` returned)"),
		text: string().desc("Text to write into the terminal"),
		noSubmit: boolean().desc("Stage the text without pressing Enter"),
		keys: string().desc(
			"Comma-separated key presses instead of text: a single character, esc, enter, tab, shift+tab, arrows, f1-f12, ctrl+<letter>, alt+<key>",
		),
		wait: boolean().desc(
			"Block until the agent in the terminal reacts and reaches --until",
		),
		until: string()
			.enum(...AGENT_WAIT_TARGETS)
			.default("settled")
			.desc(
				"With --wait: settled (finished its turn or needs input), idle, blocked, or working",
			),
		timeout: number().min(1).default(600).desc("With --wait: seconds"),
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
			withUncappedWait(terminalsSend),
			{
				workspaceId: options.workspace,
				terminalId: options.terminal,
				text: options.text ?? undefined,
				keys: options.keys ?? undefined,
				submit: !options.noSubmit,
				wait: options.wait ?? false,
				until: options.until,
				timeoutSeconds: options.timeout,
			},
			tools,
		);
	},
});
