import { positional } from "@superset/cli-framework";
import { pagesGet } from "@superset/tools/operations/pages/get";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { pageRefFromArg } from "../pageRef";

export default command({
	description: "Show a page",
	args: [positional("page").required().desc("Page id, slug or link")],
	run: async ({ ctx, args }) =>
		runOperation(
			pagesGet,
			pageRefFromArg(args.page as string),
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
