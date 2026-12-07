import { number, positional } from "@superset/cli-framework";
import { environmentsBuilds } from "@superset/tools/operations/environments/builds";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "List an environment's builds, newest first",
	args: [positional("environment").required().desc("Environment ID")],
	options: {
		limit: number().desc("How many builds to show (default 20)"),
	},
	run: async ({ ctx, args, options }) =>
		runOperation(
			environmentsBuilds,
			{
				environmentId: args.environment as string,
				limit: options.limit ?? undefined,
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
