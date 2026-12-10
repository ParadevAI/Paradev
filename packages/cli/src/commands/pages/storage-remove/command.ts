import { positional, string } from "@superset/cli-framework";
import { pagesStorageRemove } from "@superset/tools/operations/pages/storage-remove";
import { command } from "../../../lib/command";
import { runOperation } from "../../../lib/tool-context";
import { pageRefFromArg } from "../pageRef";
import { storageScope, storageTools } from "../storageTools";

export default command({
	description: "Remove your value under a key in a page's storage",
	args: [positional("page").required().desc("Page id, slug or link")],
	options: {
		key: string().required().desc("The key to remove"),
		scope: string().desc("slot (default), private, or shared"),
	},
	run: async ({ ctx, args, options }) => {
		const { data } = await runOperation(
			pagesStorageRemove,
			{
				...pageRefFromArg(args.page as string),
				key: options.key,
				scope: storageScope(options.scope),
			},
			storageTools(ctx),
		);
		return { data, message: "Removed." };
	},
});
