import { positional } from "@superset/cli-framework";
import { environmentsConfigUnset } from "@superset/tools/operations/environments/config/unset";
import { command } from "../../../../lib/command";
import {
	createCliToolContext,
	runOperation,
} from "../../../../lib/tool-context";

export default command({
	description: "Remove one key from an environment's config.toml",
	args: [
		positional("environment").required().desc("Environment ID"),
		positional("key")
			.required()
			.desc("Dotted key, such as mcp.allow or terminals.dev"),
	],
	run: async ({ ctx, args }) =>
		runOperation(
			environmentsConfigUnset,
			{
				environmentId: args.environment as string,
				key: args.key as string,
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
