import { positional, string } from "@superset/cli-framework";
import { environmentsSecretsDelete } from "@superset/tools/operations/environments/secrets/delete";
import { command } from "../../../../lib/command";
import {
	createCliToolContext,
	runOperation,
} from "../../../../lib/tool-context";

export default command({
	sandbox: false,
	description: "Delete a variable from an environment",
	args: [positional("name").required().desc("Variable name")],
	options: {
		environment: string().desc(
			"Environment ID (see: paradev environments list); required when the organization has several",
		),
	},
	run: async ({ ctx, args, options }) =>
		runOperation(
			environmentsSecretsDelete,
			{
				environmentId: options.environment ?? undefined,
				key: args.name as string,
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
