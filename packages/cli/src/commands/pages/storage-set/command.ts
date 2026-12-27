import { positional, string } from "@superset/cli-framework";
import { pagesStorageSet } from "@superset/tools/operations/pages/storage-set";
import { command } from "../../../lib/command";
import { runOperation } from "../../../lib/tool-context";
import { pageRefFromArg } from "../pageRef";
import { parseStorageValue, storageScope, storageTools } from "../storageTools";

export default command({
	description: "Store a JSON value under a key in a page's storage",
	args: [positional("page").required().desc("Page id, slug or link")],
	options: {
		key: string().required().desc("The key to write"),
		value: string()
			.required()
			.desc(`JSON value to store; for a string, quote it: '"text"'`),
		scope: string().desc("slot (default), private, or shared"),
	},
	run: async ({ ctx, args, options }) => {
		const { data } = await runOperation(
			pagesStorageSet,
			{
				...pageRefFromArg(args.page as string),
				key: options.key,
				value: parseStorageValue(options.value, "--value"),
				scope: storageScope(options.scope),
			},
			storageTools(ctx),
		);
		return { data, message: "Saved." };
	},
});
