import { boolean, positional } from "@superset/cli-framework";
import { environmentsRebuild } from "@superset/tools/operations/environments/rebuild";
import { withUncappedWait } from "@superset/tools/operations/wait-timeout";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"Build an environment's snapshot again from its [install]; new workspaces keep starting from the current one until it succeeds",
	args: [positional("environment").required().desc("Environment ID")],
	options: {
		wait: boolean().desc("Wait for the build to finish; exit 1 if it fails"),
	},
	run: async ({ ctx, args, options }) =>
		runOperation(
			withUncappedWait(environmentsRebuild, 15 * 60),
			{
				environmentId: args.environment as string,
				wait: options.wait ?? undefined,
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
