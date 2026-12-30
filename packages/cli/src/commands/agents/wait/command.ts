import { boolean, number, string } from "@superset/cli-framework";
import { AGENT_WAIT_TARGETS } from "@superset/tools";
import { agentsWait } from "@superset/tools/operations/agents/wait";
import { withPendingRequests } from "@superset/tools/operations/sessions/pending-requests";
import { withUncappedWait } from "@superset/tools/operations/wait-timeout";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"Block until an agent reaches a state: settled (finished its turn or needs input), idle, blocked, or working",
	options: {
		workspace: string().required().desc("Workspace ID"),
		host: string().desc(
			"Host the workspace lives on, or `cloud` (default: the cloud if your account has cloud workspaces, else this machine)",
		),
		local: boolean().desc("The workspace is on this machine"),
		terminal: string().desc(
			"Terminal ID the agent runs in (the sessionId `agents create` returned for a terminal)",
		),
		session: string().desc(
			"Chat session ID of an agent that runs as a chat (the sessionId `agents create` returned for a chat)",
		),
		until: string()
			.enum(...AGENT_WAIT_TARGETS)
			.default("settled")
			.desc("State to wait for"),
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
		const result = await runOperation(
			withUncappedWait(agentsWait),
			{
				workspaceId: options.workspace,
				terminalId: options.terminal ?? undefined,
				sessionId: options.session ?? undefined,
				until: options.until,
				timeoutSeconds: options.timeout,
			},
			tools,
		);
		const { sessionId, pendingRequests } = result.data;
		if (!sessionId) return result;
		return {
			...result,
			message: withPendingRequests(result.message, pendingRequests, {
				workspaceId: options.workspace,
				sessionId,
				host: options.host ?? undefined,
				local: options.local ?? undefined,
			}),
		};
	},
});
