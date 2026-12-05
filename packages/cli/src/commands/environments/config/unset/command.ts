import { CLIError, positional } from "@superset/cli-framework";
import { command } from "../../../../lib/command";
import { changeKey } from "../configKeys";

export default command({
	description: "Remove one key from an environment's config.toml",
	args: [
		positional("environment").required().desc("Environment ID"),
		positional("key")
			.required()
			.desc("Dotted key, such as mcp.allow or terminals.dev"),
	],
	run: async ({ ctx, args }) => {
		const organizationId = ctx.config.organizationId;
		if (!organizationId) {
			throw new CLIError("No active organization", "Run: paradev auth login");
		}
		return changeKey({
			api: ctx.api,
			organizationId,
			environment: args.environment as string,
			key: args.key as string,
			values: [undefined],
		});
	},
});
