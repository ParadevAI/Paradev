import { positional, string } from "@superset/cli-framework";
import { pagesDuplicate } from "@superset/tools/operations/pages/duplicate";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { pageRefFromArg } from "../pageRef";

export default command({
	description: "Copy a page into a new private page of your own",
	args: [positional("page").required().desc("Page id or slug")],
	options: {
		title: string().desc('Title of the copy (defaults to "<title> (copy)")'),
	},
	run: async ({ ctx, args, options }) =>
		runOperation(
			pagesDuplicate,
			{ ...pageRefFromArg(args.page as string), title: options.title },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
