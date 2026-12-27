import { readFileSync } from "node:fs";
import { positional } from "@superset/cli-framework";
import { environmentsConfigSet } from "@superset/tools/operations/environments/config/set";
import { command } from "../../../../lib/command";
import {
	createCliToolContext,
	runOperation,
} from "../../../../lib/tool-context";

export default command({
	description:
		"Set one key of an environment's config.toml; the value is JSON when the key takes it, else text, and @path reads it from a file",
	args: [
		positional("environment").required().desc("Environment ID"),
		positional("key")
			.required()
			.desc("Dotted key, such as mcp.allow or terminals.dev.run"),
		positional("value")
			.required()
			.desc(
				`The value, such as '["linear@superset"]', "bun dev" or @install.sh`,
			),
	],
	run: async ({ ctx, args }) => {
		const value = args.value as string;
		return runOperation(
			environmentsConfigSet,
			{
				environmentId: args.environment as string,
				key: args.key as string,
				value: value.startsWith("@")
					? readFileSync(value.slice(1), "utf-8").trimEnd()
					: value,
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
	},
});
