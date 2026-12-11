import { positional } from "@superset/cli-framework";
import { environmentsConfigGet } from "@superset/tools/operations/environments/config/get";
import { command } from "../../../../lib/command";
import {
	createCliToolContext,
	runOperation,
} from "../../../../lib/tool-context";

export default command({
	description:
		"Print an environment's stored config.toml, or one key of it as JSON",
	args: [
		positional("environment").required().desc("Environment ID"),
		positional("key").desc(
			"Dotted key, such as mcp.allow or terminals.dev.run",
		),
	],
	run: async ({ ctx, args }) => {
		const {
			data: { name: _name, ...data },
			message,
		} = await runOperation(
			environmentsConfigGet,
			{
				environmentId: args.environment as string,
				key: (args.key as string | undefined) ?? undefined,
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
		return { data, message };
	},
});
