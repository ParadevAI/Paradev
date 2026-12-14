import { boolean, CLIError, positional, string } from "@superset/cli-framework";
import { workspacesOpen } from "@superset/tools/operations/workspaces/open";
import { resolveWorkspaceHost } from "../../../lib/cloud-workspaces";
import { command } from "../../../lib/command";
import { openUrl, workspaceLinks } from "../../../lib/open-url";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Open a workspace in the Paradev desktop app",
	args: [positional("id").required().desc("Workspace ID")],
	options: {
		host: string().desc(
			"Host the workspace lives on, or `cloud` (default: the cloud if your account has cloud workspaces, else this machine)",
		),
		local: boolean().desc("The workspace is on this machine"),
		print: boolean().desc(
			"Print the deep link URL instead of opening the desktop app",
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
		const { data: workspace } = await runOperation(
			workspacesOpen,
			{ hostId, id: args.id as string },
			tools,
		);
		const { url, webUrl } = workspaceLinks(workspace.id);

		if (!options.print) {
			try {
				await openUrl(url);
			} catch (err) {
				throw new CLIError(
					"Failed to open desktop app",
					err instanceof Error ? err.message : String(err),
				);
			}
		}

		return {
			data: { id: workspace.id, name: workspace.name, url, webUrl },
			message: options.print
				? url
				: `Opening "${workspace.name}" in Paradev desktop`,
		};
	},
});
