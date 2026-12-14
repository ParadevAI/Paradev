import { boolean, positional, string } from "@superset/cli-framework";
import { ToolError } from "@superset/tools";
import {
	isArchiveReport,
	workspacesDelete,
} from "@superset/tools/operations/workspaces/delete";
import { resolveWorkspaceHost } from "../../../lib/cloud-workspaces";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { reportArchive } from "./reportArchive";

export default command({
	description:
		"Archive workspaces by ID: cloud workspaces by default if your account has them, else on this machine; --local or --host picks a host. A cloud sandbox stops within a minute and is deleted after 7 days; a restore before then keeps its disk. On a host, a worktree's folder is removed with any uncommitted changes; its branch stays, so a restore brings back only committed work",
	aliases: ["delete"],
	args: [positional("ids").required().variadic().desc("Workspace IDs")],
	options: {
		host: string().desc("Host the workspaces live on, or `cloud`"),
		local: boolean().desc("The workspaces are on this machine"),
	},
	run: async ({ ctx, args, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		const hostId = await resolveWorkspaceHost(
			{ host: options.host, local: options.local },
			ctx.api,
			tools.organizationId,
		);
		try {
			const { data } = await runOperation(
				workspacesDelete,
				{ hostId, ids: args.ids as string[] },
				tools,
			);
			return reportArchive(data, hostId);
		} catch (error) {
			if (error instanceof ToolError && isArchiveReport(error.data)) {
				return reportArchive(error.data, hostId);
			}
			throw error;
		}
	},
});
