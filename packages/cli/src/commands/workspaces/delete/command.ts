import { boolean, positional, string } from "@superset/cli-framework";
import { ToolError } from "@superset/tools";
import {
	isArchiveReport,
	workspacesDelete,
} from "@superset/tools/operations/workspaces/delete";
import { resolveWorkspaceHost } from "../../../lib/cloud-workspaces";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { reportBatch } from "../reportBatch";

export default command({
	description:
		"Delete workspaces on a host now: the project's teardown runs, then the worktree folder is removed with any uncommitted changes, and the workspace cannot be restored. The local branch stays unless you pass --delete-branch. Use workspaces archive to put one away instead. Cloud workspaces are archived, the same as workspaces archive",
	args: [positional("ids").required().variadic().desc("Workspace IDs")],
	options: {
		host: string().desc("Host the workspaces live on, or `cloud`"),
		local: boolean().desc("The workspaces are on this machine"),
		deleteBranch: boolean().desc(
			"Force-delete local branches without confirmation (git branch -D). This can discard unmerged commits. Host workspaces only",
		),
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
				{
					hostId,
					ids: args.ids as string[],
					deleteBranch: options.deleteBranch ?? undefined,
				},
				tools,
			);
			return reportBatch(data, hostId, "Deleted");
		} catch (error) {
			if (error instanceof ToolError && isArchiveReport(error.data)) {
				return reportBatch(error.data, hostId, "Deleted");
			}
			throw error;
		}
	},
});
