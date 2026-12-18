import { boolean, positional, string } from "@superset/cli-framework";
import { ToolError } from "@superset/tools";
import { workspacesArchive } from "@superset/tools/operations/workspaces/archive";
import { isArchiveReport } from "@superset/tools/operations/workspaces/delete";
import { resolveWorkspaceHost } from "../../../lib/cloud-workspaces";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { reportBatch } from "../reportBatch";

export default command({
	description:
		"Archive workspaces by ID: cloud workspaces by default if your account has them, else on this machine; --local or --host picks a host. A cloud sandbox stops within a minute and is deleted after 7 days; a restore before then keeps its disk. On a host the workspace leaves the sidebar, and a minute later its teardown runs (not for a workspace on the project's own checkout) and its chats and terminals stop (a terminal open in a window stops once closed); the host deletes it after its retention setting (3 days by default), keeping its branch and saving uncommitted changes (not gitignored files) to refs/paradev/archived/<workspace-id>; a session with unsaved work stays archived. workspaces unarchive restores either kind; workspaces delete removes a host workspace now",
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
				workspacesArchive,
				{ hostId, ids: args.ids as string[] },
				tools,
			);
			return reportBatch(data, hostId, "Archived");
		} catch (error) {
			if (error instanceof ToolError && isArchiveReport(error.data)) {
				return reportBatch(error.data, hostId, "Archived");
			}
			throw error;
		}
	},
});
