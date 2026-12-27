import { boolean, positional, string } from "@superset/cli-framework";
import { workspacesUnarchive } from "@superset/tools/operations/workspaces/unarchive";
import { resolveWorkspaceHost } from "../../../lib/cloud-workspaces";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"Restore an archived workspace (see workspaces list --archived): a cloud workspace by default if your account has them, else one on this machine; --local or --host picks a host. A cloud workspace keeps its disk within 7 days of archiving; a host workspace comes back to the sidebar and runs setup again if its teardown already ran",
	aliases: ["restore"],
	args: [positional("id").required().desc("Workspace ID")],
	options: {
		host: string().desc("Host the workspace lives on, or `cloud`"),
		local: boolean().desc("The workspace is on this machine"),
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
		return runOperation(
			workspacesUnarchive,
			{ id: args.id as string, hostId },
			tools,
		);
	},
});
