import { string } from "@superset/cli-framework";
import { environmentsSave } from "@superset/tools/operations/environments/save";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	sandbox: false,
	description:
		"Save a ready cloud workspace as a new environment that new workspaces fork from; restarts the workspace",
	options: {
		workspace: string().required().desc("Cloud workspace ID"),
		name: string().required().desc("Name for the new environment"),
		scope: string()
			.enum("organization", "personal")
			.desc("Who can use it (default: same as the workspace's environment)"),
	},
	run: async ({ ctx, options }) =>
		runOperation(
			environmentsSave,
			{
				workspaceId: options.workspace,
				name: options.name,
				scope: options.scope ?? undefined,
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
