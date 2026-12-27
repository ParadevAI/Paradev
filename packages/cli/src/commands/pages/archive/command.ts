import { positional } from "@superset/cli-framework";
import { pagesArchive } from "@superset/tools/operations/pages/archive";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { pageRefFromArg } from "../pageRef";

export default command({
	description:
		"Archive a page: hide it from lists while its link keeps working",
	args: [positional("page").required().desc("Page id or slug")],
	run: async ({ ctx, args }) =>
		runOperation(
			pagesArchive,
			pageRefFromArg(args.page as string),
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
