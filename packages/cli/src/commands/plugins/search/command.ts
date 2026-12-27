import { number, positional } from "@superset/cli-framework";
import { pluginsSearch } from "@superset/tools/operations/plugins/search";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Find plugins that can do something, installed or not",
	args: [
		positional("query")
			.required()
			.desc("What you want done, e.g. 'linear issues' or 'send email'"),
	],
	options: {
		limit: number()
			.int()
			.min(1)
			.max(20)
			.default(8)
			.desc("Most results to show"),
	},
	run: async ({ ctx, args, options }) =>
		runOperation(
			pluginsSearch,
			{ query: args.query as string, limit: options.limit },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
