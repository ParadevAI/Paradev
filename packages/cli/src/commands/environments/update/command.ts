import { readFileSync } from "node:fs";
import { boolean, CLIError, positional, string } from "@superset/cli-framework";
import { environmentsUpdate } from "@superset/tools/operations/environments/update";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	sandbox: false,
	description:
		"Rename an environment, change who can use it, or set the config.toml its builds and cloud workspaces run",
	args: [positional("environment").required().desc("Environment ID")],
	options: {
		name: string().desc("New name"),
		scope: string().enum("organization", "personal").desc("Who can use it"),
		config: string().desc(
			"Path to a config.toml to store as the environment's config; without one, the cloud reads the primary repository's own .paradev/config.toml",
		),
		clearConfig: boolean().desc("Remove the environment's config"),
	},
	run: async ({ ctx, args, options }) => {
		if (options.config && options.clearConfig) {
			throw new CLIError("Pass --config or --clear-config, not both");
		}
		const tools = createCliToolContext(ctx, {
			host: undefined,
			local: undefined,
		});
		return runOperation(
			environmentsUpdate,
			{
				environmentId: args.environment as string,
				name: options.name ?? undefined,
				scope: options.scope ?? undefined,
				config: options.clearConfig
					? null
					: options.config
						? readFileSync(options.config, "utf-8")
						: undefined,
			},
			tools,
		);
	},
});
