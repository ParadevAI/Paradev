import { positional } from "@superset/cli-framework";
import { environmentsRestore } from "@superset/tools/operations/environments/restore";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	sandbox: false,
	description:
		"Make an earlier build's snapshot the one new workspaces start from, without building",
	args: [
		positional("environment").required().desc("Environment ID"),
		positional("build")
			.required()
			.desc("Build ID, from: paradev environments builds"),
	],
	run: async ({ ctx, args }) =>
		runOperation(
			environmentsRestore,
			{
				environmentId: args.environment as string,
				buildId: args.build as string,
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
