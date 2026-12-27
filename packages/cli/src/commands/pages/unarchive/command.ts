import { positional } from "@superset/cli-framework";
import { pagesUnarchive } from "@superset/tools/operations/pages/unarchive";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { pageRefFromArg } from "../pageRef";

export default command({
	description: "Put an archived page back in lists",
	args: [positional("page").required().desc("Page id or slug")],
	run: async ({ ctx, args }) =>
		runOperation(
			pagesUnarchive,
			pageRefFromArg(args.page as string),
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
